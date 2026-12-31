// Module serveur interne : range chaque appel dans la fiche de la bonne personne, et prévient l'équipe.
import { NotificationType, Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parisDay } from "@/lib/affiliation/format";
import { notifyTeamSafely, publishTeamEvent } from "@/lib/notifications/notify";
import { sendPushToUsers } from "@/lib/notifications/push";
import { cleanPhone, contactName } from "@/lib/prospection/rules";
import { stopFollowUps, toProspect } from "@/lib/prospection/server";
import { outcome } from "./zadarma";

type Caller = { name: string; company: string; href: string; prospectId?: string };

/** Un standard peut servir à plusieurs personnes : celle avec qui nous avons échangé en dernier. */
async function whoHas(phone: string, prospectId?: string | null): Promise<Caller | null> {
  if (!phone) return null;
  const rows = await prisma.prospect.findMany({ where: prospectId ? { id: prospectId } : { telephone: phone }, include: { events: { where: { kind: { in: ["email", "whatsapp", "appel", "reponse"] } }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } } } });
  const last = (r: (typeof rows)[number]) => r.events[0]?.createdAt.getTime() ?? 0;
  const row = rows.sort((a, b) => last(b) - last(a))[0];
  if (row) {
    const p = toProspect(row);
    return { name: contactName(p) || p.societe, company: p.societe, href: `/interface/affiliation/prospection/contacts/${p.id}`, prospectId: p.id };
  }
  const pros = await prisma.affiliate.findMany({ select: { id: true, company: true, firstName: true, lastName: true, phone: true } });
  const pro = pros.find((x) => x.phone && cleanPhone(x.phone) === phone);
  return pro ? { name: [pro.firstName, pro.lastName].filter(Boolean).join(" ") || pro.company, company: pro.company, href: `/interface/affiliation/${pro.id}` } : null;
}

/** Le numéro d'un poste interne (« 100 ») n'est pas un correspondant. */
const outside = (value: string | undefined) => (value && value.replace(/\D/g, "").length >= 8 ? value : "");
const readable = (raw: string) => cleanPhone(raw) || (/^\d+$/.test(raw) ? `+${raw}` : raw);
const lasted = (seconds: number) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min${seconds % 60 ? ` ${String(seconds % 60).padStart(2, "0")}` : ""}`);

/** Un appel lancé depuis ce site : Zadarma ne dit pas d'où vient un appel passé. Gardé à part des appels reçus. */
export const LAUNCH = "site-";
const launch = (raw: string) => prisma.phoneCall.findFirst({ where: { id: { startsWith: LAUNCH }, phone: readable(raw), endedAt: null, startedAt: { gte: new Date(Date.now() - 3 * 3_600_000) } }, orderBy: { startedAt: "desc" } });
const isOut = (form: Record<string, string>) => form.event.startsWith("NOTIFY_OUT_");
const other = (form: Record<string, string>) => outside(isOut(form) ? form.destination : form.caller_id);

/** Cet appel est-il déjà suivi ici : lancé d'ici, ou annoncé ici quand il a sonné ? */
export async function followsCall(form: Record<string, string>): Promise<boolean> {
  if (isOut(form)) return !!(await launch(other(form)));
  return !!(await prisma.phoneCall.findUnique({ where: { id: form.pbx_call_id ?? "" }, select: { id: true } }));
}
/** Ce numéro est-il celui d'un prospect ou d'un partenaire de ce site ? Rien, si l'appel ne vient pas de l'extérieur. */
export async function knowsNumber(form: Record<string, string>): Promise<boolean | null> {
  const raw = other(form);
  return raw ? !!(await whoHas(cleanPhone(raw))) : null;
}

const RINGS = 5;
const RING_EVERY = 5_000;
const team = async () => (await prisma.user.findMany({ where: { role: Role.ADMINISTRATEUR }, select: { id: true } })).map((u) => u.id);
/** L'écran d'appel de l'interface se met à jour partout. */
const refresh = (id: string) => publishTeamEvent({ kind: "updated", eventKey: `PROSPECT_CALL:${id}` });

/** Le téléphone sonne : le nom à afficher, et l'alerte sur tous les appareils de l'équipe. */
export async function incomingCall(form: Record<string, string>): Promise<{ name: string | null; ring: () => Promise<void> }> {
  const raw = outside(form.caller_id);
  const id = form.pbx_call_id;
  if (!raw || !id) return { name: null, ring: async () => {} };
  const who = await whoHas(cleanPhone(raw));
  const { count } = await prisma.phoneCall.createMany({ data: [{ id, phone: readable(raw), name: who?.name, company: who?.company, href: who?.href, prospectId: who?.prospectId }], skipDuplicates: true });
  const title = who ? `${who.name} vous appelle` : "Appel d'un numéro inconnu";
  const body = who ? [who.company !== who.name ? who.company : "", readable(raw)].filter(Boolean).join(", ") : readable(raw);
  // Une alerte ne sonne qu'une fois : elle se répète, à la même place, tant que personne n'a décroché.
  const ring = async () => {
    if (!count) return;
    await refresh(id);
    const people = await team();
    for (let i = 0; i < RINGS; i++) {
      if (i) {
        await new Promise((r) => setTimeout(r, RING_EVERY));
        const now = await prisma.phoneCall.findUnique({ where: { id }, select: { answeredAt: true, endedAt: true } });
        if (!now || now.answeredAt || now.endedAt) return;
      }
      await sendPushToUsers(people, { title, body, url: who?.href ?? "/interface/affiliation/prospection", tag: `PROSPECT_CALL:${id}`, level: "TODO", family: "clients", kind: "prospect-call" }, { ttl: 20 }).catch((error) => console.error("[téléphone] alerte impossible", error));
    }
  };
  return { name: who?.name ?? null, ring };
}

/** Quelqu'un a décroché : les autres téléphones arrêtent de sonner. */
export async function callAnswered(form: Record<string, string>) {
  const { count } = await prisma.phoneCall.updateMany({ where: { id: form.pbx_call_id ?? "", answeredAt: null }, data: { answeredAt: new Date() } });
  if (count) await refresh(form.pbx_call_id);
}

/** L'appel est fini : il est noté dans la fiche. Quelqu'un qui nous appelle ne reçoit plus les e-mails de la campagne. */
export async function callEnded(form: Record<string, string>) {
  const out = form.event === "NOTIFY_OUT_END";
  const raw = outside(out ? form.destination : form.caller_id);
  if (!raw || !form.pbx_call_id) return;
  const from = out ? await launch(raw) : null;
  const who = await whoHas(cleanPhone(raw), from?.prospectId);
  const seconds = Math.max(0, Number(form.duration) || 0);
  // Sans poste, c'est la messagerie ou l'accueil qui a répondu : personne ne lui a parlé.
  const answered = form.disposition === "answered" && (out || !!(form.internal || form.last_internal));
  const title = out ? (answered ? `Appel passé, ${lasted(seconds)}` : `Appel passé, ${outcome(form.disposition)}`) : answered ? `Appel reçu, ${lasted(seconds)}` : "Appel manqué";
  if (!answered) console.info(`[téléphone] ${form.event} : ${form.disposition}, code ${form.status_code ?? "absent"}`);
  if (!out || from) await prisma.phoneCall.updateMany({ where: { id: from?.id ?? form.pbx_call_id, endedAt: null }, data: { endedAt: new Date() } });
  if (who?.prospectId) {
    const id = who.prospectId;
    try {
      await prisma.$transaction(async (db) => {
        await db.prospectEvent.create({ data: { id: `ligne-${form.pbx_call_id}`, prospectId: id, day: parisDay(), kind: "ligne", title } });
        if (out) return;
        await stopFollowUps(id, "Vous a appelé", {}, db);
        // Un appel manqué se rappelle aujourd'hui. Un appel pris reste seulement à noter.
        if (!answered) await db.prospect.updateMany({ where: { id, optedOut: false, status: { in: ["a_contacter", "contacte", "interesse"] } }, data: { relance: parisDay() } });
        await db.prospect.updateMany({ where: { id, status: "a_contacter" }, data: { status: "contacte" } });
      });
    } catch (error) {
      // Le même appel annoncé deux fois : le premier a tout fait.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return;
      throw error;
    }
  }
  if (!out && !answered) {
    await notifyTeamSafely({
      type: NotificationType.PROSPECT_CALL_MISSED, targetType: who?.prospectId ? "PROSPECT" : null, targetId: who?.prospectId ?? null,
      // Même clé que la sonnerie : sur le téléphone, « appel manqué » prend sa place.
      eventKey: `PROSPECT_CALL:${form.pbx_call_id}`, dedupe: "ever",
      metadata: { name: who?.name ?? null, company: who?.company ?? null, phone: readable(raw), href: who?.href ?? null },
    });
  }
  await refresh(form.pbx_call_id);
}
