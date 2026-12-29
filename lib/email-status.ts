/**
 * Retours de distribution des e-mails (webhook Resend) : remis, rejeté, signalé comme indésirable.
 *
 * Staging et production envoient avec le même compte Resend, et Resend envoie les retours de tous les envois à
 * chaque webhook déclaré. Chaque e-mail porte donc une étiquette « env » (lib/resend-rate-limited.ts) et chaque
 * environnement ne garde que les retours des siens. Un retour sans étiquette (e-mail parti avant la mise en place)
 * ne vaut que pour la production.
 */
import { EmailDeliveryStatus, NotificationType, ProfilType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { emailEnvironmentTag } from "@/lib/email-test-marker";
import type { ReceivedEvent } from "@/lib/prospection/inbound";
import { handleProspectMailEvent } from "@/lib/prospection/server";
import { notifyTeamSafely, resolveTeamNotificationsSafely } from "@/lib/notifications/notify";
import { describeEmailStatus, type EmailStatusView } from "@/lib/utils/email-status-view";

export interface ResendWebhookEvent {
  type: string;
  created_at?: string;
  data?: {
    email_id?: string;
    to?: string[] | string;
    subject?: string;
    tags?: unknown;
    bounce?: { type?: string; subType?: string; message?: string };
  };
}

export type ResendEventResult = { handled: true; email: string; status: EmailDeliveryStatus } | { handled: false; reason: string };

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Valeur de l'étiquette « env » (Resend la renvoie en objet { env: "…" } ; la forme liste est aussi acceptée). */
export function eventEnvironment(tags: unknown): string | null {
  if (Array.isArray(tags)) {
    const tag = tags.find((t) => t && typeof t === "object" && (t as { name?: unknown }).name === "env") as { value?: unknown } | undefined;
    return typeof tag?.value === "string" ? tag.value : null;
  }
  if (tags && typeof tags === "object") {
    const value = (tags as Record<string, unknown>).env;
    return typeof value === "string" ? value : null;
  }
  return null;
}

/** Raison du rejet, en français, d'après la classification de Resend. */
function bounceReason(bounce: { type?: string; subType?: string } | undefined): string {
  const sub = (bounce?.subType || "").toLowerCase();
  if (sub.includes("suppress")) return "l'adresse a déjà été rejetée auparavant, Resend bloque les envois vers elle";
  if (sub === "mailboxfull") return "boîte de réception pleine";
  if (sub === "messagetoolarge") return "message trop lourd";
  if (sub === "contentrejected" || sub === "attachmentrejected") return "message refusé par la messagerie du destinataire";
  if (bounce?.type === "Permanent") return "l'adresse n'existe pas";
  return "messagerie du destinataire indisponible";
}

/** Enregistre un retour de Resend (déjà authentifié par sa signature). Sans effet sur les autres environnements. */
export async function handleResendEvent(event: ResendWebhookEvent): Promise<ResendEventResult> {
  if (event.type === "email.received") {
    const { receiveReply } = await import("@/lib/prospection/inbound");
    const result = await receiveReply(event as ReceivedEvent);
    return { handled: false, reason: result.handled ? "réponse rangée dans la prospection" : result.reason ?? "réponse ignorée" };
  }
  const env = eventEnvironment(event.data?.tags);
  const mine = emailEnvironmentTag();
  if (env ? env !== mine : mine !== "production") return { handled: false, reason: "autre environnement" };

  // E-mails de prospection : suivis à part, jamais mélangés aux adresses des clients.
  const permanent = event.type === "email.bounced" && event.data?.bounce?.type === "Permanent";
  if (await handleProspectMailEvent(event.data?.email_id, event.type, permanent ? bounceReason(event.data?.bounce) : "")) {
    return { handled: false, reason: "e-mail de prospection" };
  }

  const recipients = (Array.isArray(event.data?.to) ? event.data?.to : [event.data?.to]).filter(
    (to): to is string => typeof to === "string" && to.includes("@"),
  );
  // Plusieurs destinataires : un rejet ne dit pas lequel. Nos e-mails aux clients n'en ont qu'un.
  if (recipients.length !== 1) return { handled: false, reason: "pas un seul destinataire" };
  const email = normalizeEmail(recipients[0]);

  let status: EmailDeliveryStatus;
  let detail: string | null = null;
  switch (event.type) {
    case "email.delivered":
      status = EmailDeliveryStatus.DELIVERED;
      break;
    case "email.bounced":
      status = event.data?.bounce?.type === "Permanent" ? EmailDeliveryStatus.BOUNCED : EmailDeliveryStatus.SOFT_BOUNCED;
      detail = bounceReason(event.data?.bounce);
      break;
    case "email.complained":
      status = EmailDeliveryStatus.COMPLAINED;
      break;
    default:
      return { handled: false, reason: "événement non suivi" };
  }

  const parsed = event.created_at ? new Date(event.created_at) : new Date();
  const eventAt = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const previous = await prisma.emailAddressStatus.findUnique({ where: { email } });
  // Retour arrivé en retard : un plus récent a déjà été enregistré.
  if (previous && previous.eventAt > eventAt) return { handled: false, reason: "retour plus ancien que le dernier connu" };
  // Un rejet passager n'efface pas un rejet définitif.
  if (status === EmailDeliveryStatus.SOFT_BOUNCED && previous?.status === EmailDeliveryStatus.BOUNCED) {
    return { handled: false, reason: "adresse déjà rejetée" };
  }

  const data = {
    status,
    eventAt,
    detail,
    subject: event.data?.subject?.slice(0, 300) ?? null,
    resendEmailId: event.data?.email_id ?? null,
    ...(status === EmailDeliveryStatus.DELIVERED ? { deliveredAt: eventAt } : {}),
    ...(status === EmailDeliveryStatus.BOUNCED ? { bouncedAt: eventAt } : {}),
  };
  await prisma.emailAddressStatus.upsert({ where: { email }, create: { email, ...data }, update: data });

  if (status === EmailDeliveryStatus.BOUNCED && previous?.status !== EmailDeliveryStatus.BOUNCED) {
    await notifyBounce(email, detail, data.subject);
  } else if (status === EmailDeliveryStatus.DELIVERED && previous?.status === EmailDeliveryStatus.BOUNCED) {
    // L'adresse marche de nouveau : le rejet signalé n'est plus à traiter.
    await resolveTeamNotificationsSafely({ eventKeys: [bounceEventKey(email)] });
  }
  return { handled: true, email, status };
}

export const bounceEventKey = (email: string) => `EMAIL_BOUNCED:${normalizeEmail(email)}`;

/** Prévient l'équipe si l'adresse rejetée est celle d'un client (pas d'un compte qui n'a jamais saisi son code). */
async function notifyBounce(email: string, reason: string | null, subject: string | null) {
  const owner =
    (await prisma.person.findUnique({ where: { email }, select: { client: { select: { id: true, profilType: true } } } }))?.client ??
    (await prisma.entreprise.findUnique({ where: { email }, select: { client: { select: { id: true, profilType: true } } } }))?.client ??
    null;
  if (!owner) return;
  await notifyTeamSafely({
    type: NotificationType.EMAIL_BOUNCED,
    targetType: "CLIENT",
    targetId: owner.id,
    eventKey: bounceEventKey(email),
    dedupe: true,
    metadata: {
      clientId: owner.id,
      email,
      reason,
      subject,
      role: owner.profilType === ProfilType.LOCATAIRE ? "LOCATAIRE" : owner.profilType === ProfilType.PROPRIETAIRE ? "PROPRIETAIRE" : null,
    },
  });
}

/**
 * « Adresse e-mail rejetée » encore ouvertes dont l'adresse a été corrigée (plus aucune personne ni société ne l'a)
 * ou marche de nouveau : elles sortent de l'onglet. Après la modification d'une fiche, et chaque matin.
 */
export async function resolveStaleBounces(clientId?: string): Promise<number> {
  const open = await prisma.notification.findMany({
    where: {
      type: NotificationType.EMAIL_BOUNCED,
      resolvedAt: null,
      ...(clientId ? { metadata: { path: ["clientId"], equals: clientId } } : {}),
    },
    select: { eventKey: true, metadata: true },
    distinct: ["eventKey"],
  });
  const stale: string[] = [];
  for (const row of open) {
    const email = typeof (row.metadata as Record<string, unknown> | null)?.email === "string" ? normalizeEmail((row.metadata as { email: string }).email) : null;
    if (!email || !row.eventKey) continue;
    const [person, entreprise, status] = await Promise.all([
      prisma.person.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } }),
      prisma.entreprise.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } }),
      prisma.emailAddressStatus.findUnique({ where: { email }, select: { status: true } }),
    ]);
    if ((!person && !entreprise) || status?.status !== EmailDeliveryStatus.BOUNCED) stale.push(row.eventKey);
  }
  if (stale.length > 0) await resolveTeamNotificationsSafely({ eventKeys: stale });
  return stale.length;
}

/** Dernier retour connu pour chaque adresse (clé : adresse en minuscules). */
export async function getEmailDeliveryStatuses(emails: Array<string | null | undefined>) {
  const list = Array.from(new Set(emails.filter((e): e is string => !!e).map(normalizeEmail)));
  if (list.length === 0) return new Map<string, Awaited<ReturnType<typeof prisma.emailAddressStatus.findMany>>[number]>();
  const rows = await prisma.emailAddressStatus.findMany({ where: { email: { in: list } } });
  return new Map(rows.map((row) => [row.email, row]));
}

/**
 * Pastilles des adresses d'un client : retour de Resend, et preuve par le client (code saisi sur un compte à cette
 * adresse, ou lien de son formulaire, envoyé par e-mail, ouvert).
 */
export async function getEmailStatusViews(emails: Array<string | null | undefined>, opts: { linkOpenedEmail?: string | null } = {}) {
  const list = Array.from(new Set(emails.filter((e): e is string => !!e).map(normalizeEmail)));
  const views: Record<string, EmailStatusView> = {};
  if (list.length === 0) return views;
  const [statuses, verifiedUsers] = await Promise.all([
    getEmailDeliveryStatuses(list),
    prisma.user.findMany({ where: { email: { in: list, mode: "insensitive" }, emailVerified: true }, select: { email: true } }),
  ]);
  const verified = new Set(verifiedUsers.map((u) => normalizeEmail(u.email)));
  const opened = opts.linkOpenedEmail ? normalizeEmail(opts.linkOpenedEmail) : null;
  for (const email of list) {
    const row = statuses.get(email);
    views[email] = describeEmailStatus({
      status: row?.status ?? null,
      eventAt: row?.eventAt ?? null,
      detail: row?.detail ?? null,
      subject: row?.subject ?? null,
      verified: verified.has(email) ? "code" : opened === email ? "link" : null,
    });
  }
  return views;
}
