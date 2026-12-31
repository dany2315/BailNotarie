"use server";

import { NotificationType } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth-helpers";
import { parisDay } from "@/lib/affiliation/format";
import { resend } from "@/lib/resend";
import type { Patch } from "@/lib/prospection/patch";
import { NUDGE_DAYS, addDays, AFTER_CALL_MINUTES, cleanEmail, fill, isBlocked, JOBS, SAMPLE, STATUSES, unknownVariables, workday } from "@/lib/prospection/rules";
import { cleanQuoted } from "@/lib/prospection/reply-text";
import type { StoredMeta } from "@/lib/prospection/inbound";
import { inboundClient, receptionState, replyDomain, type ReceptionState } from "@/lib/prospection/reception";
import { planReminders } from "@/lib/prospection/meetings";
import { resolveTeamNotificationsSafely } from "@/lib/notifications/notify";
import { deliverProspectMail, requestSending, sentToday } from "@/lib/prospection/send";
import { applyPatch, loadBlocked, optOut, PatchError, prospectionSettings, settingsState, stopFollowUps, toProspect } from "@/lib/prospection/server";

type Result = { success: true; message?: string } | { success: false; error: string };
const fail = (error: string): Result => ({ success: false, error });

/* ---------- Enregistrement ---------- */

const id = z.string().min(1).max(200);
const day = z.string().regex(/^\d{4}-\d\d-\d\d$/);
const text = (max: number) => z.string().max(max);
const contact = {
  societe: text(300), metier: z.enum(JOBS), prenom: text(120), nom: text(120), email: text(254), telephone: text(40), site: text(500), ville: text(120),
  code_postal: text(20), siret: text(20), source: text(300), source_url: text(1000), collecte_le: text(40),
};
const follow = { status: z.enum(STATUSES as [string, ...string[]]), relance: day.nullable(), heure: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(), waiting: z.boolean() };
const message = z.object({ subject: text(300), body: text(20_000), delay: z.number().int().min(0).max(90), kind: z.literal("appel").optional() });
const ids = z.array(id).max(20_000);
const patchSchema = z.object({
  settings: z.object({
    sender: z.object({ name: text(80), role: text(120), email: text(254).refine((v) => !v || cleanEmail(v) === v) }).optional(),
    limit: z.number().int().min(1).max(10_000).nullable().optional(),
    fallbacks: z.record(z.string().max(30), text(200)).optional(),
    replyCopy: text(254).refine((v) => !v || cleanEmail(v) === v).optional(),
  }).optional(),
  templates: z.array(z.object({ id, kind: z.enum(["email", "whatsapp", "appel"]), name: text(120), subject: text(300), body: text(20_000) })).max(500).optional(),
  templatesRemoved: ids.optional(),
  drafts: z.array(z.object({ id, name: text(200), ids: ids.nullable(), messages: z.array(message.extend({ templateId: text(200) })).max(10).nullable(), step: z.number().int().min(0).max(2), at: text(10) })).max(200).optional(),
  draftsRemoved: ids.optional(),
  blocked: z.array(z.object({ id, societe: text(300), ville: text(120), email: text(254), telephone: text(40), siret: text(20), at: day })).max(5000).optional(),
  blockedRemoved: ids.optional(),
  prospectsAdded: z.array(z.object({ id, ...contact, ...follow, optedOut: z.boolean().optional(), proId: id.optional() })).max(2000).optional(),
  prospectsChanged: z.array(z.object({ id, fields: z.object({ ...contact, ...follow }).partial() })).max(2000).optional(),
  prospectsRemoved: ids.optional(),
  events: z.array(z.object({ id, at: day, kind: z.enum(["import", "email", "whatsapp", "appel", "note", "statut", "reponse", "ouvert", "stop", "inscrit", "absence", "ligne"]), title: text(500), text: text(20_000).optional(), prospectId: id })).max(20_000).optional(),
  recipients: z.array(z.object({ campaignId: id, id, fields: z.object({ state: z.enum(["en_cours", "fini", "arrete"]), next: day.nullable(), reason: text(200).nullable(), opened: z.boolean(), replied: z.boolean(), registered: z.boolean() }).partial() })).max(5000).optional(),
  calls: z.array(z.object({ campaignId: id, id, step: z.number().int().min(0).max(9), made: z.boolean() })).max(500).optional(),
  campaignsChanged: z.array(z.object({ id, status: z.enum(["en_cours", "pause", "arrete"]).optional(), messages: z.array(message).min(1).max(10).optional() })).max(200).optional(),
  campaignsRemoved: ids.optional(),
  campaignsCreated: z.array(z.object({ id, name: text(200), created: day, messages: z.array(message).min(1).max(10), ids: ids.min(1) })).max(5).optional(),
});

export async function saveProspection(input: Patch): Promise<Result> {
  const user = await requireStaff();
  const parsed = patchSchema.safeParse(input);
  if (!parsed.success) {
    console.error("[prospection] changement refusé", parsed.error.issues.slice(0, 3));
    return fail("Une information est trop longue ou mal écrite. Corrigez-la, puis recommencez.");
  }
  try {
    const { launch, called: followed } = await applyPatch(parsed.data as Patch, user.name || user.email);
    if (launch) await requestSending();
    // L'e-mail qui suit un appel sans réponse attend une demi-heure.
    if (followed) await requestSending(AFTER_CALL_MINUTES);
    const { prospectsChanged = [], events = [] } = parsed.data;
    const dated = prospectsChanged.filter((p) => p.fields.heure || p.fields.relance || p.fields.status === "a_rappeler").map((p) => p.id);
    // Le rendez-vous est enregistré : une alerte impossible à préparer ne doit pas dire le contraire.
    if (dated.length) await planReminders(dated).catch((error) => console.error("[prospection] alerte de rendez-vous non préparée", error));
    const called = Array.from(new Set(events.filter((e) => e.kind === "appel").map((e) => e.prospectId))).slice(0, 50);
    for (const targetId of called) await resolveTeamNotificationsSafely({ targetType: "PROSPECT", targetId, types: [NotificationType.PROSPECT_CALL_MISSED, NotificationType.PROSPECT_CALL_DUE] });
    return { success: true };
  } catch (error) {
    if (error instanceof PatchError) return fail(error.message);
    console.error("[prospection] changement non enregistré", error);
    return fail("Le changement n'a pas pu être enregistré. Réessayez dans un instant.");
  }
}

/* ---------- Envois ---------- */

const mailSchema = z.object({ subject: z.string().trim().min(1).max(300), body: z.string().trim().min(1).max(20_000) });

/** Un e-mail écrit à une seule personne : il part tout de suite, et la suite automatique s'arrête. */
export async function sendProspectEmail(input: { id: string; subject: string; body: string }): Promise<Result> {
  const user = await requireStaff();
  const parsed = mailSchema.extend({ id }).safeParse(input);
  if (!parsed.success || unknownVariables(`${input.subject}\n${input.body}`).length) return fail("Le message est vide ou contient une variable mal écrite.");
  const row = await prisma.prospect.findUnique({ where: { id: parsed.data.id } });
  if (!row) return fail("Cette fiche n'existe plus.");
  const p = toProspect(row);
  const settings = settingsState(await prospectionSettings());
  if (p.optedOut || isBlocked(p, { blocked: await loadBlocked() })) return fail("Cette personne ne veut plus être contactée.");
  if (!p.email) return fail("Cette fiche n'a pas d'adresse e-mail.");
  // Le récap demandé par une personne intéressée part même quand le maximum du jour est atteint.
  if (p.status !== "interesse" && settings.limit && (await sentToday()) >= settings.limit) return fail(`Le maximum de ${settings.limit} e-mails par jour est atteint.`);
  const mail = { subject: fill(parsed.data.subject, p, settings), body: fill(parsed.data.body, p, settings) };
  let sent: Awaited<ReturnType<typeof deliverProspectMail>>;
  try {
    const last = await prisma.prospectEvent.findFirst({ where: { prospectId: p.id, kind: "reponse", messageId: { not: null } }, orderBy: { createdAt: "desc" }, select: { meta: true } });
    const { rfc, refs } = (last?.meta as StoredMeta | null) ?? {};
    sent = await deliverProspectMail(p, mail, settings, rfc ? { thread: { id: rfc, refs: refs || rfc } } : {});
  } catch (error) {
    console.error("[prospection] e-mail non envoyé", error);
    return fail("L'e-mail n'est pas parti. Réessayez dans un instant.");
  }
  if (!sent.ok) return fail(sent.error);
  const today = parisDay();
  await prisma.$transaction(async (db) => {
    await db.prospectEvent.create({ data: { id: `e-${sent.id}`, prospectId: p.id, day: today, kind: "email", title: `E-mail envoyé : ${mail.subject}`, text: mail.body, messageId: sent.id, authorName: user.name } });
    await db.prospect.update({ where: { id: p.id }, data: { waiting: false, ...(p.status === "a_rappeler" || p.heure ? {} : { relance: workday(addDays(today, p.status === "interesse" ? NUDGE_DAYS : 4)) }), ...(p.status === "a_contacter" ? { status: "contacte" } : {}) } });
    await stopFollowUps(p.id, "Vous avez pris le relais", {}, db);
  });
  await resolveTeamNotificationsSafely({ targetType: "PROSPECT", targetId: p.id });
  return { success: true };
}

/** Le même e-mail, envoyé à la personne connectée. */
export async function sendTestEmail(input: { subject: string; body: string; prospectId?: string }): Promise<Result> {
  const user = await requireStaff();
  const parsed = mailSchema.safeParse(input);
  if (!parsed.success) return fail("Écrivez un objet et un message.");
  const row = input.prospectId ? await prisma.prospect.findUnique({ where: { id: String(input.prospectId) } }) : null;
  // Les liens du test ne sont rattachés à personne : les ouvrir ne désinscrit pas le prospect.
  const p = { ...(row ? toProspect(row) : SAMPLE), id: SAMPLE.id };
  const settings = settingsState(await prospectionSettings());
  try {
    const sent = await deliverProspectMail(p, { subject: `Test : ${fill(parsed.data.subject, p, settings)}`, body: fill(parsed.data.body, p, settings) }, settings, { to: user.email });
    return sent.ok ? { success: true, message: `Il arrive à ${user.email}.` } : fail(sent.error);
  } catch (error) {
    console.error("[prospection] test non envoyé", error);
    return fail("Le test n'est pas parti. Réessayez dans un instant.");
  }
}

/** Le domaine de cette adresse est-il prêt chez Resend ? « null » : impossible à savoir avec notre clé. */
export async function checkSenderDomain(email: string): Promise<{ ready: boolean | null }> {
  await requireStaff();
  const domain = cleanEmail(email).split("@")[1];
  if (!domain) return { ready: false };
  try {
    const { data, error } = await (inboundClient() ?? resend).domains.list();
    if (error || !data) return { ready: null };
    return { ready: data.data.some((d) => d.name.toLowerCase() === domain && d.status === "verified") };
  } catch {
    return { ready: null };
  }
}

/** Où en est la réception des réponses, et à quelle adresse elles arrivent. */
export async function checkReception(): Promise<{ state: ReceptionState; domain: string }> {
  await requireStaff();
  const { senderEmail } = await prospectionSettings();
  return { state: await receptionState(senderEmail, true), domain: replyDomain(senderEmail) };
}

/** Le message cité sous une réponse, lu seulement quand on le demande. */
export async function readQuoted(eventId: string): Promise<string> {
  await requireStaff();
  const row = await prisma.prospectEvent.findUnique({ where: { id: String(eventId) }, select: { meta: true } });
  return cleanQuoted((row?.meta as StoredMeta | null)?.rest ?? "");
}

/* ---------- Public ---------- */

/** Lien en bas des e-mails : sans compte ni question. */
export async function unsubscribeProspect(prospectId: string): Promise<{ success: boolean }> {
  if (typeof prospectId !== "string" || prospectId.length > 200) return { success: false };
  try {
    // Fiche déjà supprimée : l'adresse n'est plus chez nous, il n'y a rien de plus à faire.
    await optOut(prospectId);
    return { success: true };
  } catch (error) {
    console.error("[prospection] désinscription non enregistrée", error);
    return { success: false };
  }
}
