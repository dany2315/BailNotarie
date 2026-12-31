// Module serveur interne : envoi des e-mails de prospection.
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parisDay, siteUrl } from "@/lib/affiliation/format";
import { inngest } from "@/lib/inngest/client";
import { isProductionEmailEnvironment } from "@/lib/email-test-marker";
import { resendSendEmail } from "@/lib/resend-rate-limited";
import { ProspectEmail } from "./email";
import { inboundClient, receptionState, replyAddress } from "./reception";
import { addDays, advance, afterCall, AFTER_CALL_MINUTES, canSend, fill, isCall, isOff, knownPro, matchesBlocked, originSentence, sendingHours, stepName, workday, type Campaign, type Prospect } from "./rules";
import { loadBlocked, prospectionSettings, settingsState, stopFollowUps, toProspect } from "./server";

type Settings = ReturnType<typeof settingsState>;
export type SendResult = { ok: true; id: string } | { ok: false; kind: "adresse" | "reglage" | "essai"; error: string };

/** Hors production, un e-mail de prospection ne part jamais vers un vrai professionnel. */
export async function allowedHere(to: string) {
  if (isProductionEmailEnvironment() || to.endsWith("@resend.dev")) return true;
  return !!(await prisma.user.findFirst({ where: { email: { equals: to, mode: "insensitive" }, role: { in: [Role.ADMINISTRATEUR, Role.OPERATEUR, Role.REVIEWER] } }, select: { id: true } }));
}

/** Met en page et envoie un message déjà rempli. Une panne passagère lève une erreur : rien n'est parti. */
export async function deliverProspectMail(p: Prospect, mail: { subject: string; body: string }, settings: Settings, options: { to?: string; key?: string; thread?: { id: string; refs: string } } = {}): Promise<SendResult> {
  const to = options.to ?? p.email;
  if (!canSend(settings)) return { ok: false, kind: "reglage", error: "Remplissez d'abord l'adresse d'envoi et le nombre d'e-mails par jour, dans Réglages." };
  if (!(await allowedHere(to))) return { ok: false, kind: "essai", error: "Site de test : cet e-mail ne part pas vers un vrai professionnel." };
  const id = encodeURIComponent(p.id);
  const { sender } = settings;
  // Tant que la réception n'est pas prête, les réponses vont dans la boîte de l'adresse d'envoi : aucune ne se perd.
  const replyTo = !options.to && (await receptionState(sender.email)) === "active" ? replyAddress(p.id, sender) : sender.email;
  const result = await resendSendEmail({
    from: `"${`${sender.name}, BailNotarie`.replace(/["<>\\\r\n]/g, " ")}" <${sender.email}>`,
    to,
    replyTo,
    subject: mail.subject.replace(/\s+/g, " ").trim(),
    react: ProspectEmail({ body: mail.body, name: sender.name, role: sender.role, origin: originSentence(p), unsubscribe: `${siteUrl()}/desinscription/${id}` }),
    headers: {
      "List-Unsubscribe": `<${siteUrl()}/api/desinscription/${id}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      ...(options.key ? { "X-Entity-Ref-ID": options.key } : {}),
      // Range notre message dans la même conversation, chez la personne.
      ...(options.thread ? { "In-Reply-To": options.thread.id, References: options.thread.refs } : {}),
    },
    tags: [{ name: "type", value: "prospection" }],
    // La clé habituelle du site est limitée à bailnotarie.fr : le domaine de prospection part avec l'autre.
  }, inboundClient() ?? undefined);
  if (result.data?.id) return { ok: true, id: result.data.id };
  const { message = "", name = "" } = result.error ?? {};
  if (/domain|from|api.?key|quota|testing emails/i.test(`${name} ${message}`)) {
    return { ok: false, kind: "reglage", error: /quota/i.test(`${name} ${message}`) ? "Le quota d'e-mails de Resend est atteint." : "Resend refuse cette adresse d'envoi. Vérifiez que son domaine est validé." };
  }
  if (/validation|invalid/i.test(name)) return { ok: false, kind: "adresse", error: "Cette adresse e-mail est refusée." };
  throw new Error(`Resend : ${message || name || "réponse vide"}`);
}

export const sentToday = () => prisma.prospectEvent.count({ where: { kind: "email", day: parisDay() } });

/** Pourquoi cette personne ne doit plus rien recevoir, relu juste avant chaque envoi. */
async function refusal(p: Prospect | null, others: { blocked: Awaited<ReturnType<typeof loadBlocked>>; pros: Array<{ id: string; company: string; email: string }> }) {
  if (!p) return "Fiche supprimée";
  if (p.optedOut || p.status === "stop" || others.blocked.some((b) => matchesBlocked(p, b))) return "Ne plus contacter";
  if (p.status === "inscrit" || knownPro(p, others)) return "Inscrit";
  if (p.status === "pas_interesse") return "Refus";
  if (p.status === "interesse") return "Intéressé";
  if (p.status === "a_rappeler") return "À rappeler";
  if (p.waiting) return "A répondu";
  if (!p.email) return "Sans e-mail";
  return null;
}

type Due = { campaignId: string; prospectId: string; sent: string[]; next: string | null };
/** Sans téléphone, l'appel ne peut pas avoir lieu : la suite continue sans lui. */
async function skipCalls(calls: Due[], stepsOf: Map<string, Campaign["messages"]>) {
  if (!calls.length) return false;
  const silent = new Set((await prisma.prospect.findMany({ where: { id: { in: calls.map((r) => r.prospectId) }, telephone: "" }, select: { id: true } })).map((p) => p.id));
  let moved = false;
  for (const r of calls.filter((x) => silent.has(x.prospectId))) {
    const { count } = await prisma.prospectRecipient.updateMany({ where: { campaignId: r.campaignId, prospectId: r.prospectId, state: "en_cours", sent: { equals: r.sent } }, data: advance(stepsOf.get(r.campaignId)!, r.sent, false) });
    moved ||= count > 0;
  }
  return moved;
}

/** Les personnes appelées il y a moins d'une demi-heure : l'e-mail qui suit l'appel attend encore. */
export async function justCalled(ids: string[]) {
  if (!ids.length) return new Set<string>();
  const rows = await prisma.prospectEvent.findMany({ where: { prospectId: { in: ids }, kind: "appel", createdAt: { gt: new Date(Date.now() - AFTER_CALL_MINUTES * 60_000) } }, select: { prospectId: true } });
  return new Set(rows.map((r) => r.prospectId));
}

/** Fait partir une petite série : les relances d'abord, puis les premiers contacts, dans la limite du jour. */
export async function sendDueBatch(size = 20): Promise<{ sent: number; more: boolean; why?: string }> {
  const day = parisDay();
  if (isOff(day)) return { sent: 0, more: false, why: "week-end ou jour férié" };
  if (!sendingHours()) return { sent: 0, more: false, why: "la nuit" };
  const settings = settingsState(await prospectionSettings());
  if (!canSend(settings)) return { sent: 0, more: false, why: "réglages à remplir" };
  const room = settings.limit! - (await sentToday());
  if (room <= 0) return { sent: 0, more: false, why: "maximum du jour atteint" };
  const due = await prisma.prospectRecipient.findMany({
    where: { state: "en_cours", next: { lte: day }, campaign: { status: "en_cours" } },
    orderBy: [{ campaign: { createdAt: "asc" } }, { position: "asc" }],
    select: { campaignId: true, prospectId: true, sent: true, next: true },
  });
  if (!due.length) return { sent: 0, more: false, why: "rien à envoyer" };
  const campaigns = await prisma.prospectCampaign.findMany({ where: { id: { in: Array.from(new Set(due.map((r) => r.campaignId))) } } });
  const stepsOf = new Map(campaigns.map((c) => [c.id, c.messages as Campaign["messages"]]));
  const calls = due.filter((r) => isCall(stepsOf.get(r.campaignId)![r.sent.length]));
  if (await skipCalls(calls, stepsOf)) return { sent: 0, more: true };
  const early = await justCalled(due.filter((r) => afterCall(stepsOf.get(r.campaignId)!, r.sent.length)).map((r) => r.prospectId));
  const waiting = due.filter((r) => early.has(r.prospectId) && afterCall(stepsOf.get(r.campaignId)!, r.sent.length));
  const mails = due.filter((r) => !calls.includes(r) && !waiting.includes(r)).sort((a, b) => b.sent.length - a.sent.length);
  // L'e-mail qui suit un appel part le même jour : sa place est gardée avant d'écrire à de nouvelles personnes.
  // Un appel oublié depuis plusieurs jours ne bloque plus rien.
  const kept = calls.filter((r) => r.next! >= addDays(day, -3) && stepsOf.get(r.campaignId)![r.sent.length + 1]?.delay === 0).length + waiting.length;
  const following = mails.filter((r) => r.sent.length).slice(0, room);
  const allowed = [...following, ...mails.filter((r) => !r.sent.length).slice(0, Math.max(0, room - following.length - kept))];
  const batch = allowed.slice(0, size);
  if (!batch.length) return { sent: 0, more: false, why: mails.length ? "places gardées pour les e-mails d'après appel" : "rien à envoyer" };
  const [blocked, pros] = await Promise.all([
    loadBlocked(),
    prisma.affiliate.findMany({ select: { id: true, company: true, email: true } }),
  ]);
  let sent = 0;
  for (const r of batch) {
    const messages = stepsOf.get(r.campaignId)!;
    const row = await prisma.prospect.findUnique({ where: { id: r.prospectId } });
    const p = row && toProspect(row);
    const why = await refusal(p, { blocked, pros });
    if (why || !p) { await stopFollowUps(r.prospectId, why ?? "Fiche supprimée"); continue; }
    const step = r.sent.length;
    const message = messages[step];
    if (!message) { await stopFollowUps(r.prospectId, "Message introuvable"); continue; }
    const then = advance(messages, [...r.sent, day], !!p.telephone);
    const mail = { subject: fill(message.subject, p, settings), body: fill(message.body, p, settings) };
    const key = { campaignId: r.campaignId, prospectId: r.prospectId };
    const eventId = `${r.campaignId}:${step}:${r.prospectId}`;

    // Réservé avant l'envoi : en cas de coupure, mieux vaut un e-mail perdu qu'un e-mail reçu deux fois.
    const reserved = await prisma.$transaction(async (db) => {
      const { count } = await db.prospectRecipient.updateMany({
        where: { ...key, state: "en_cours", next: r.next, sent: { equals: r.sent }, campaign: { status: "en_cours" } },
        data: then,
      });
      if (!count) return false;
      await db.prospectEvent.create({ data: { id: eventId, prospectId: p.id, day, kind: "email", title: step ? `${stepName(messages, step)} envoyée : ${mail.subject}` : `E-mail envoyé : ${mail.subject}`, text: mail.body } });
      return true;
    });
    if (!reserved) continue;
    const undo = () => prisma.$transaction([
      prisma.prospectEvent.deleteMany({ where: { id: eventId } }),
      prisma.prospectRecipient.updateMany({ where: { ...key, state: { in: ["en_cours", "fini"] } }, data: { sent: r.sent, next: r.next, state: "en_cours" } }),
      // Arrêtée entre-temps (réponse, désinscription) : elle le reste, sans l'e-mail qui n'est pas parti.
      prisma.prospectRecipient.updateMany({ where: { ...key, state: "arrete" }, data: { sent: r.sent } }),
    ]);

    let result: SendResult;
    try {
      result = await deliverProspectMail(p, mail, settings, { key: eventId });
    } catch (error) {
      await undo();
      throw error;
    }
    if (!result.ok) {
      await undo();
      if (result.kind === "reglage") {
        console.error("[prospection] envoi arrêté :", result.error);
        // Rien ne sert d'insister : la campagne attend que l'équipe la reprenne.
        await prisma.prospectCampaign.updateMany({ where: { id: r.campaignId, status: "en_cours" }, data: { status: "pause" } });
        return { sent, more: false, why: result.error };
      }
      await stopFollowUps(p.id, result.kind === "essai" ? "Site de test : e-mail non envoyé" : "Adresse refusée");
      continue;
    }
    sent++;
    await prisma.prospectEvent.updateMany({ where: { id: eventId }, data: { messageId: result.id } });
    // Suite terminée sans réponse : on ne dérange plus la personne.
    await prisma.prospect.updateMany({ where: { id: p.id, optedOut: false, affiliateId: null }, data: { relance: null } });
    await prisma.prospect.updateMany({ where: { id: p.id, status: "a_contacter" }, data: { status: "contacte" } });
  }
  return { sent, more: allowed.length > batch.length };
}

/** Demande un départ, tout de suite ou dans quelques minutes. Sans réponse d'Inngest, le prochain passage automatique s'en charge. */
export async function requestSending(minutes = 0) {
  try {
    await inngest.send({ name: "prospection/send.requested", data: {}, ...(minutes ? { ts: Date.now() + minutes * 60_000 + 5_000 } : {}) });
  } catch (error) {
    console.error("[prospection] départ non demandé", error);
  }
}
