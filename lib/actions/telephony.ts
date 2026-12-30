"use server";

import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth-helpers";
import { cleanPhone, isBlocked } from "@/lib/prospection/rules";
import { loadBlocked, toProspect } from "@/lib/prospection/server";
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

export type LiveCall = { id: string; phone: string; name: string | null; company: string | null; href: string | null; prospectId: string | null; answered: boolean };
/** L'appel qui sonne ou qui est en cours. */
export async function currentCall(): Promise<LiveCall | null> {
  await requireStaff();
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  // Une fin d'appel perdue en route ne laisse pas l'écran affiché.
  const row = await prisma.phoneCall.findFirst({ where: { endedAt: null, OR: [{ answeredAt: null, startedAt: { gte: ago(2) } }, { answeredAt: { gte: ago(60) } }] }, orderBy: { startedAt: "desc" } });
  return row && { id: row.id, phone: row.phone, name: row.name, company: row.company, href: row.href, prospectId: row.prospectId, answered: !!row.answeredAt };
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
  await requireStaff();
  if (!phoneReady()) return { success: false, error: "Le téléphone n'est pas encore relié." };
  const row = await prisma.prospect.findUnique({ where: { id: String(id) } });
  const phone = cleanPhone(row?.telephone ?? "");
  if (!row || !phone) return { success: false, error: "Cette personne n'a pas de numéro français." };
  if (row.optedOut || isBlocked(toProspect(row), { blocked: await loadBlocked() })) return { success: false, error: "Cette personne ne veut plus être contactée." };
  try {
    // ESSAI (staging) : combien d'appels refusés depuis cette version.
    const failures = await prisma.prospectEvent.count({ where: { kind: "ligne", title: "Appel passé, l'opérateur a refusé l'appel", createdAt: { gte: new Date("2026-12-30T17:37:00Z") } } });
    await ringThenCall(phone, POST.test(post ?? "") ? post : undefined, failures);
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Zadarma ne répond pas." };
  }
}
