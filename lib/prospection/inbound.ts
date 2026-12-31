// Module serveur interne : une réponse arrive chez Resend, elle est rangée dans la fiche de la personne.
import { NotificationType, Prisma } from "@prisma/client";
import { toPlainText } from "@react-email/render";
import { prisma } from "@/lib/prisma";
import { parisDay, siteUrl } from "@/lib/affiliation/format";
import { notifyTeamSafely } from "@/lib/notifications/notify";
import { resendSendEmail } from "@/lib/resend-rate-limited";
import { ReplyCopyEmail } from "./email";
import { inboundClient, prospectIdIn } from "./reception";
import { asksToStop, isAutoReply, splitReply } from "./reply-text";
import { cleanEmail, contactName, type MailMeta } from "./rules";
import { allowedHere } from "./send";
import { optOut, prospectionSettings, stopFollowUps, toProspect } from "./server";

export interface ReceivedEvent {
  data?: { email_id?: string; from?: string; to?: string[] | string; cc?: string[] | null; received_for?: string[] | null; subject?: string };
}
/** Ce que la base garde en plus de ce que l'écran affiche. */
export type StoredMeta = MailMeta & { rfc?: string; refs?: string; rest?: string };

const list = (v: string[] | string | null | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
const bare = (v: string) => cleanEmail(/<([^>]+)>/.exec(v)?.[1] ?? v);

/** Staging et production reçoivent tous les messages : seul le site qui connaît la personne le garde. */
async function findProspect(data: NonNullable<ReceivedEvent["data"]>) {
  const id = prospectIdIn([...list(data.received_for), ...list(data.to), ...list(data.cc)]);
  if (id) return prisma.prospect.findUnique({ where: { id } });
  const from = bare(data.from ?? "");
  // Sans adresse de réponse reconnue : quelqu'un à qui nous avons déjà écrit.
  return from ? prisma.prospect.findFirst({ where: { email: from, events: { some: { kind: "email" } } }, orderBy: { updatedAt: "desc" } }) : null;
}

export async function receiveReply(event: ReceivedEvent): Promise<{ handled: boolean; reason?: string }> {
  const emailId = event.data?.email_id;
  if (!emailId) return { handled: false, reason: "sans identifiant" };
  if (/^(mailer-daemon|postmaster)@/i.test(bare(event.data?.from ?? ""))) return { handled: false, reason: "message technique" };
  const row = await findProspect(event.data!);
  if (!row) return { handled: false, reason: "personne inconnue ici" };
  if (await prisma.prospectEvent.findUnique({ where: { messageId: emailId }, select: { id: true } })) return { handled: false, reason: "déjà reçu" };

  const client = inboundClient();
  // Erreur levée : Resend renverra l'événement plus tard, rien n'est perdu.
  if (!client) throw new Error("RESEND_INBOUND_API_KEY manquante : réponse non lue");
  const { data: mail, error } = await client.emails.receiving.get(emailId);
  if (error || !mail) throw new Error(`Réponse illisible chez Resend : ${error?.message ?? "vide"}`);

  const p = toProspect(row);
  const from = bare(mail.from);
  const body = mail.text?.trim() || (mail.html ? toPlainText(mail.html) : "");
  const { text, signature, social, quoted } = splitReply(body);
  const files = (mail.attachments ?? []).filter((f) => !text || f.content_disposition !== "inline" || !/^image\//.test(f.content_type)).slice(0, 20).map((f) => ({ id: f.id, name: (f.filename || "Pièce jointe").slice(0, 200), size: Number(f.size) || 0 }));
  const dmarc = (mail as unknown as { authentication?: { dmarc?: string } }).authentication?.dmarc;
  const refs = [Object.entries(mail.headers ?? {}).find(([k]) => k.toLowerCase() === "references")?.[1] ?? "", mail.message_id].join(" ").trim().split(/\s+/).slice(-10).join(" ");
  const meta: StoredMeta = {
    subject: (mail.subject ?? "").slice(0, 300),
    ...(from && from !== p.email ? { from } : {}),
    ...(files.length ? { files } : {}),
    ...(dmarc === "fail" ? { unsure: true } : {}),
    ...(quoted ? { quoted: true, rest: quoted.slice(0, 20_000) } : {}),
    ...(signature ? { signature: signature.slice(0, 1_500) } : {}),
    ...(social.length ? { social } : {}),
    rfc: mail.message_id, refs,
  };
  const auto = isAutoReply(mail.headers ?? {}, mail.subject ?? "");
  // Expéditeur douteux ou autre adresse : la demande d'arrêt est lue par l'équipe, pas appliquée toute seule.
  const stop = !auto && dmarc !== "fail" && from === p.email && asksToStop(text);
  const shown = text.slice(0, 20_000) || (files.length ? "" : "(message vide)");

  try {
    await prisma.$transaction(async (db) => {
      await db.prospectEvent.create({ data: { id: `recu-${emailId}`, prospectId: p.id, day: parisDay(), kind: auto ? "absence" : "reponse", title: auto ? "Réponse automatique" : "Il a répondu par e-mail", text: shown, messageId: emailId, meta: meta as Prisma.InputJsonValue } });
      if (auto || stop) return;
      await db.prospect.updateMany({ where: { id: p.id, optedOut: false }, data: { waiting: true } });
      await db.prospect.updateMany({ where: { id: p.id, status: "a_contacter" }, data: { status: "contacte" } });
      await stopFollowUps(p.id, "A répondu", { replied: true, opened: true }, db);
    });
  } catch (error) {
    // Le même événement livré deux fois en même temps : le premier a tout fait.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { handled: false, reason: "déjà reçu" };
    throw error;
  }
  if (auto) return { handled: true };
  if (stop) {
    await optOut(p.id, "Il a demandé par e-mail à ne plus être contacté");
    return { handled: true };
  }

  const name = contactName(p) || p.societe;
  const excerpt = shown.replace(/\s+/g, " ").trim().slice(0, 160) || "Pièce jointe";
  await notifyTeamSafely({ type: NotificationType.PROSPECT_REPLIED, targetType: "PROSPECT", targetId: p.id, eventKey: `PROSPECT_REPLIED:${emailId}`, dedupe: "ever", metadata: { name, company: p.societe, excerpt } });
  const { replyCopy, senderEmail } = await prospectionSettings();
  if (replyCopy && senderEmail) {
    try {
      if (await allowedHere(replyCopy)) await resendSendEmail({
        from: `"Réponses BailNotarie" <${senderEmail}>`,
        to: replyCopy,
        subject: `${name} vous a répondu`,
        react: ReplyCopyEmail({ name, company: p.societe, text: shown, files: files.map((f) => f.name), href: `${siteUrl()}/interface/affiliation/prospection/messagerie?avec=${encodeURIComponent(p.id)}` }),
        tags: [{ name: "type", value: "copie-reponse" }],
      }, inboundClient() ?? undefined);
    } catch (error) {
      // La réponse est déjà rangée : une copie manquée ne la fait pas revenir.
      console.error("[prospection] copie non envoyée", error);
    }
  }
  return { handled: true };
}
