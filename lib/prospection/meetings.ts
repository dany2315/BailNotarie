// Module serveur interne : l'alerte avant un rendez-vous téléphonique.
import { NotificationType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parisDay } from "@/lib/affiliation/format";
import { inngest } from "@/lib/inngest/client";
import { notifyTeamSafely } from "@/lib/notifications/notify";
import { contactName } from "./rules";
import { toProspect } from "./server";

const BEFORE = 10 * 60_000;
export type Reminder = { id: string; day: string; heure: string };

/** Une heure de Paris, été comme hiver. */
export function parisInstant(day: string, heure: string): number {
  const utc = Date.parse(`${day}T${heure}:00Z`);
  const shown = Date.parse(`${new Date(utc).toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).replace(" ", "T")}Z`);
  return utc - (shown - utc);
}

/** Prépare les alertes des rendez-vous d'aujourd'hui encore à venir : chaque matin, et quand on en fixe un pour le jour même. */
export async function planReminders(ids?: string[]) {
  const day = parisDay();
  const rows = await prisma.prospect.findMany({ where: { status: { in: ["a_rappeler", "inscrit"] }, relance: day, heure: { not: null }, ...(ids ? { id: { in: ids } } : {}) }, select: { id: true, heure: true } });
  const now = Date.now();
  const events = rows.flatMap(({ id, heure }) => {
    const at = parisInstant(day, heure!);
    return at <= now ? [] : [{ id: `rdv-${id}-${day}-${heure}`, name: "prospection/meeting.reminder", data: { id, day, heure: heure! } satisfies Reminder, ts: Math.max(now, at - BEFORE) }];
  });
  if (events.length) await inngest.send(events);
  return events.length;
}

/** Le rendez-vous a pu être déplacé ou annulé entre-temps : on relit la fiche avant d'alerter. */
export async function remind({ id, day, heure }: Reminder) {
  const row = await prisma.prospect.findFirst({ where: { id, status: { in: ["a_rappeler", "inscrit"] }, relance: day, heure, optedOut: false } });
  if (!row) return { sent: false };
  const p = toProspect(row);
  await notifyTeamSafely({
    type: NotificationType.PROSPECT_CALL_DUE, targetType: "PROSPECT", targetId: id, eventKey: `PROSPECT_RDV:${id}:${day}:${heure}`, dedupe: "ever",
    metadata: { name: contactName(p) || p.societe, company: p.societe, phone: p.telephone, heure },
  });
  return { sent: true };
}
