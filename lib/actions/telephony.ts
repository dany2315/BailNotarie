"use server";

import { randomUUID } from "crypto";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth-helpers";
import { sendPushToUsers } from "@/lib/notifications/push";
import { cleanPhone, contactName, isBlocked } from "@/lib/prospection/rules";
import { loadBlocked, toProspect } from "@/lib/prospection/server";
import { LAUNCH } from "@/lib/telephony/calls";
import { connectPhone, dialable, forwardPost, phoneReady, phoneState, ringThenCall, type PhoneState } from "@/lib/telephony/zadarma";

export async function checkPhone(): Promise<PhoneState> {
  await requireStaff();
  return phoneState();
}

export async function plugPhone(): Promise<PhoneState> {
  await requireStaff();
  try {
    await connectPhone();
  } catch (error) {
    return { state: "erreur", error: error instanceof Error ? error.message : "inconnue" };
  }
  return phoneState();
}

export type LiveCall = { id: string; phone: string; name: string | null; company: string | null; href: string | null; prospectId: string | null; answered: boolean; /** Depuis qu'il sonne, ou depuis qu'on a décroché. */ seconds: number; ended: string | null };
/** Les appels reçus à montrer : ceux qui sonnent ou durent, puis ceux qui restent à noter. Plusieurs à la fois en cas de double appel. */
export async function currentCalls(): Promise<LiveCall[]> {
  await requireStaff();
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const rows = await prisma.phoneCall.findMany({
    where: { NOT: { id: { startsWith: LAUNCH } }, OR: [
      // Une fin d'appel perdue en route ne laisse pas l'écran affiché.
      { endedAt: null, answeredAt: null, startedAt: { gte: ago(2) } },
      { endedAt: null, answeredAt: { gte: ago(60) } },
      { answeredAt: { not: null }, prospectId: { not: null }, endedAt: { gte: ago(120) } },
    ] },
    orderBy: { startedAt: "desc" }, take: 10,
  });
  const done = rows.filter((r) => r.endedAt);
  const events = done.length ? await prisma.prospectEvent.findMany({ where: { prospectId: { in: done.map((r) => r.prospectId!) }, kind: { in: ["appel", "ligne"] }, createdAt: { gte: done[done.length - 1].startedAt } }, select: { id: true, prospectId: true, kind: true, title: true, createdAt: true } }) : [];
  return rows
    // Quelqu'un de l'équipe l'a déjà noté.
    .filter((r) => !r.endedAt || !events.some((e) => e.kind === "appel" && e.prospectId === r.prospectId && e.createdAt >= r.startedAt))
    .map((r) => ({
      id: r.id, phone: r.phone, name: r.name, company: r.company, href: r.href, prospectId: r.prospectId, answered: !!r.answeredAt,
      seconds: Math.max(0, Math.round((Date.now() - (r.answeredAt ?? r.startedAt).getTime()) / 1000)),
      ended: r.endedAt ? events.find((e) => e.id === `ligne-${r.id}`)?.title ?? "Appel reçu" : null,
    }));
}

const POST = /^\d{3}$/;
/** Choisit le téléphone portable qui sonne pour ce poste. Vide : plus de transfert. */
export async function setPostMobile(post: string, mobile: string): Promise<{ success: true } | { success: false; error: string }> {
  await requireStaff();
  const digits = dialable(String(mobile));
  if (!POST.test(post)) return { success: false, error: "Poste inconnu." };
  if (mobile.trim() && !digits) return { success: false, error: "Ce numéro n'est pas complet. Pour l'étranger, commencez par + et l'indicatif." };
  try {
    await forwardPost(post, digits);
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Zadarma ne répond pas." };
  }
}

/** Notre téléphone sonne, puis la personne est appelée. Une seule à la fois, lancée à la main. */
export async function callProspect(id: string, post?: string): Promise<{ success: true } | { success: false; error: string }> {
  const user = await requireStaff();
  if (!phoneReady()) return { success: false, error: "Le téléphone n'est pas encore relié." };
  const row = await prisma.prospect.findUnique({ where: { id: String(id) } });
  const phone = cleanPhone(row?.telephone ?? "");
  if (!row || !phone) return { success: false, error: "Cette personne n'a pas de numéro français." };
  if (row.optedOut || isBlocked(toProspect(row), { blocked: await loadBlocked() })) return { success: false, error: "Cette personne ne veut plus être contactée." };
  // Noté avant de sonner : c'est ce qui dit, à la fin, que l'appel est parti d'ici.
  const trace = `${LAUNCH}${randomUUID()}`;
  try {
    await prisma.phoneCall.create({ data: { id: trace, phone, prospectId: row.id } });
    await ringThenCall(phone, POST.test(post ?? "") ? post : undefined);
    // L'application Zadarma ne montre que le numéro : une alerte dit qui est appelé, seulement chez la personne qui appelle.
    const p = toProspect(row);
    const name = contactName(p) || p.societe;
    after(() => sendPushToUsers([user.id], { title: `Vous appelez ${name}`, body: [p.societe !== name ? p.societe : "", phone].filter(Boolean).join(", "), url: `/interface/affiliation/prospection/contacts/${p.id}`, tag: `PROSPECT_OUT:${p.id}`, level: "TODO", family: "clients", kind: "prospect-call" }, { ttl: 30 }).then(() => undefined, (error) => console.error("[téléphone] alerte impossible", error)));
    return { success: true };
  } catch (error) {
    await prisma.phoneCall.deleteMany({ where: { id: trace } });
    return { success: false, error: error instanceof Error ? error.message : "Zadarma ne répond pas." };
  }
}
