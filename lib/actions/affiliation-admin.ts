"use server";

import { AffiliateCommissionStatus as CS, AffiliateStatus, AffiliateWithdrawalStatus as WS, ProfilType, Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth-helpers";
import { getActorName } from "@/lib/actions/bail-audit-log";
import { resolveTeamNotificationsSafely } from "@/lib/notifications/notify";
import { NOT_SIGNED, SUSPENDED_REASON, commissionReviewKey, sameOwnerReason, syncAllCommissions, syncBailCommissionSafely } from "@/lib/affiliation/commissions";
import { NAMED_CLIENT, clientEmail, clientName, euroText, euros, parisDay } from "@/lib/affiliation/format";
import { queueAffiliateMail } from "@/lib/affiliation/queue";
import { newReferralToken } from "@/lib/affiliation/referrals";
import { eraseFile, withdrawalKey } from "@/lib/affiliation/withdrawals";

type Result = { success: true; message?: string } | { success: false; error: string };

const admin = async () => getActorName(await requireRole([Role.ADMINISTRATEUR]));
const log = (affiliateId: string, action: string, actorName: string, detail?: string) => prisma.affiliateLog.create({ data: { affiliateId, action, detail, actorName } });
const done = (message?: string): Result => {
  revalidatePath("/interface/affiliation", "layout");
  revalidatePath("/pro/espace", "layout");
  return { success: true, message };
};
const fail = (error: string): Result => ({ success: false, error });

/* ---------- Compte ---------- */

export async function setAffiliateSuspended(id: string, suspended: boolean): Promise<Result> {
  const actor = await admin();
  const moved = await prisma.affiliate.updateMany({
    where: { id, status: suspended ? { in: [AffiliateStatus.ACTIVE, AffiliateStatus.REVIEW] } : AffiliateStatus.SUSPENDED },
    data: { status: suspended ? AffiliateStatus.SUSPENDED : AffiliateStatus.ACTIVE, statusReason: null },
  });
  if (!moved.count) return fail("Ce compte vient d'être modifié. Rechargez la page.");
  await log(id, suspended ? "Compte suspendu" : "Compte réactivé", actor);
  if (!suspended) {
    // Baux signés pendant la suspension : la commission se débloque, sauf si le propriétaire ressemble au professionnel.
    const pro = await prisma.affiliate.findUniqueOrThrow({ where: { id } });
    const blocked = await prisma.affiliateCommission.findMany({ where: { affiliateId: id, status: CS.BLOCKED, reason: SUSPENDED_REASON }, include: { referral: { include: { client: { select: NAMED_CLIENT } } } } });
    for (const c of blocked) {
      const reason = c.referral?.client ? sameOwnerReason(pro, c.referral.client) : null;
      await prisma.affiliateCommission.updateMany({ where: { id: c.id, status: CS.BLOCKED }, data: { status: reason ? CS.BLOCKED : CS.AVAILABLE, reason } });
    }
  }
  return done();
}

const euro = z.number().min(0).max(1000).transform((n) => Math.round(n * 100));
export async function setAffiliateRates(id: string, input: { habitation: number; palier: number; commercial: number }): Promise<Result> {
  const actor = await admin();
  const parsed = z.object({ habitation: euro, palier: euro, commercial: euro }).safeParse(input);
  if (!parsed.success) return fail("Indiquez des montants entre 0 et 1 000 €.");
  const r = parsed.data;
  await prisma.affiliate.update({ where: { id }, data: { rateHousing: r.habitation, rateHousingTier: r.palier, rateCommercial: r.commercial } });
  await log(id, "Tarif changé", actor, `Habitation ${euroText(r.habitation)}, puis ${euroText(r.palier)}. Commercial ${euroText(r.commercial)}`);
  return done();
}

export async function attachOwner(id: string, email: string): Promise<Result> {
  const actor = await admin();
  const parsed = z.string().trim().toLowerCase().email().safeParse(email);
  if (!parsed.success) return fail("Cette adresse e-mail n'est pas complète.");
  const [person, company] = await Promise.all([
    prisma.person.findUnique({ where: { email: parsed.data }, select: { client: { select: { id: true, profilType: true, ...NAMED_CLIENT, referral: { select: { affiliate: { select: { id: true, company: true } } } } } } } }),
    prisma.entreprise.findUnique({ where: { email: parsed.data }, select: { client: { select: { id: true, profilType: true, ...NAMED_CLIENT, referral: { select: { affiliate: { select: { id: true, company: true } } } } } } } }),
  ]);
  const client = person?.client ?? company?.client;
  if (!client) return fail("Aucun propriétaire inscrit avec cette adresse.");
  if (client.profilType !== ProfilType.PROPRIETAIRE) return fail("Cette adresse est celle d'un locataire.");
  if (client.referral) return fail(client.referral.affiliate.id === id ? "Ce propriétaire est déjà rattaché à ce professionnel." : `Ce propriétaire a déjà été amené par ${client.referral.affiliate.company}.`);

  // Invité par ce professionnel sans être passé par le lien : on complète l'invitation.
  const invited = await prisma.affiliateReferral.findFirst({ where: { affiliateId: id, clientId: null, email: parsed.data }, select: { id: true } });
  const now = new Date();
  try {
    if (invited) await prisma.affiliateReferral.update({ where: { id: invited.id }, data: { clientId: client.id, registeredAt: now } });
    else await prisma.affiliateReferral.create({ data: { affiliateId: id, clientId: client.id, email: clientEmail(client) || parsed.data, via: "equipe", token: newReferralToken(), registeredAt: now } });
  } catch (error: any) {
    if (error?.code === "P2002") return fail("Ce propriétaire vient d'être rattaché.");
    throw error;
  }
  await log(id, "Propriétaire rattaché", actor, clientName(client));
  await syncAllCommissions(id);
  return done(`${clientName(client)} est rattaché`);
}

/* ---------- À vérifier ---------- */

export async function decideCommission(id: string, accept: boolean): Promise<Result> {
  const actor = await admin();
  const c = await prisma.affiliateCommission.findUnique({ where: { id }, include: { affiliate: { select: { status: true } } } });
  if (!c) return fail("Cette commission n'existe plus.");
  const stamp = { reviewedAt: new Date(), reviewedByName: actor };
  if (c.status === CS.PAID && c.reason === NOT_SIGNED) {
    await prisma.affiliateCommission.update({ where: { id }, data: { ...stamp, reason: "Bail plus signé, commission laissée par l'équipe." } });
  } else {
    const moved = await prisma.affiliateCommission.updateMany({
      where: { id, status: CS.BLOCKED },
      data: { ...stamp, status: accept ? CS.AVAILABLE : CS.CANCELLED, reason: accept ? null : `Refusée par l'équipe : ${c.reason ?? "contrôle"}` },
    });
    if (!moved.count) return fail("Cette commission vient d'être traitée.");
    if (accept && c.bailId) await queueAffiliateMail({ kind: "signe", affiliateId: c.affiliateId, id: c.bailId });
  }
  if (c.bailId) await resolveTeamNotificationsSafely({ eventKeys: [commissionReviewKey(c.bailId)] });
  await log(c.affiliateId, accept ? "Commission acceptée" : "Commission refusée", actor, `${c.ownerName}, ${euroText(c.amount)}`);
  return done();
}

export async function decideSignup(id: string, accept: boolean): Promise<Result> {
  const actor = await admin();
  const moved = await prisma.affiliate.updateMany({
    where: { id, status: AffiliateStatus.REVIEW },
    data: accept ? { status: AffiliateStatus.ACTIVE, statusReason: null } : { status: AffiliateStatus.REFUSED },
  });
  if (!moved.count) return fail("Cette inscription vient d'être traitée.");
  if (!accept) {
    await prisma.affiliateCommission.updateMany({
      where: { affiliateId: id, status: { in: [CS.AVAILABLE, CS.BLOCKED] } },
      data: { status: CS.CANCELLED, reason: "Inscription refusée par l'équipe.", reviewedAt: new Date(), reviewedByName: actor },
    });
  }
  await resolveTeamNotificationsSafely({ eventKeys: [`AFF_SIGNUP:${id}`] });
  await log(id, accept ? "Inscription acceptée" : "Inscription refusée", actor);
  return done();
}

/* ---------- Retraits ---------- */

/** Le bénéficiaire est enregistré à la banque : l'IBAN complet et le RIB sont effacés, il reste 4 chiffres. */
export async function registerBeneficiary(withdrawalId: string): Promise<Result> {
  const actor = await admin();
  const w = await prisma.affiliateWithdrawal.findUnique({ where: { id: withdrawalId } });
  if (!w || w.status !== WS.REQUESTED) return fail("Ce retrait vient d'être traité.");
  if (!(await eraseFile(w.ribKey))) return fail("Le RIB n'a pas pu être effacé. Réessayez dans un instant.");
  await prisma.$transaction([
    prisma.affiliateWithdrawal.update({ where: { id: w.id }, data: { ribKey: null, ribName: null, ibanCipher: null } }),
    prisma.affiliate.update({ where: { id: w.affiliateId }, data: { ibanLast4: w.ibanLast4, beneficiarySince: new Date() } }),
  ]);
  await log(w.affiliateId, "Bénéficiaire enregistré", actor, `Compte •••• ${w.ibanLast4}, IBAN complet et RIB effacés`);
  return done();
}

export async function markWithdrawalPaid(withdrawalId: string): Promise<Result> {
  const actor = await admin();
  const w = await prisma.affiliateWithdrawal.findUnique({ where: { id: withdrawalId }, include: { affiliate: { select: { beneficiarySince: true } } } });
  if (!w) return fail("Ce retrait n'existe plus.");
  if (!w.affiliate.beneficiarySince) return fail("Enregistrez d'abord le bénéficiaire.");
  const outcome = await prisma.$transaction(async (tx) => {
    if (await tx.affiliateCommission.count({ where: { withdrawalId, reason: NOT_SIGNED } })) return "Un bail de ce retrait n'est plus signé. Refusez le retrait : le solde sera recalculé.";
    const moved = await tx.affiliateWithdrawal.updateMany({ where: { id: withdrawalId, status: WS.REQUESTED }, data: { status: WS.PAID, handledAt: new Date(), handledByName: actor } });
    if (!moved.count) return "Ce retrait vient d'être traité.";
    await tx.affiliateCommission.updateMany({ where: { withdrawalId, status: CS.REQUESTED }, data: { status: CS.PAID } });
    return null;
  });
  if (outcome) return fail(outcome);
  await resolveTeamNotificationsSafely({ eventKeys: [withdrawalKey(withdrawalId)] });
  await log(w.affiliateId, "Retrait versé", actor, euroText(w.amount));
  await queueAffiliateMail({ kind: "verse", affiliateId: w.affiliateId, id: w.id });
  return done();
}

export async function refuseWithdrawal(withdrawalId: string, reason: string): Promise<Result> {
  const actor = await admin();
  const text = String(reason ?? "").trim().slice(0, 500);
  if (!text) return fail("Écrivez le motif.");
  const w = await prisma.affiliateWithdrawal.findUnique({ where: { id: withdrawalId }, include: { commissions: { select: { bailId: true } } } });
  if (!w) return fail("Ce retrait n'existe plus.");
  const moved = await prisma.$transaction(async (tx) => {
    const refused = await tx.affiliateWithdrawal.updateMany({ where: { id: withdrawalId, status: WS.REQUESTED }, data: { status: WS.REFUSED, reason: text, handledAt: new Date(), handledByName: actor, ibanCipher: null } });
    if (refused.count) await tx.affiliateCommission.updateMany({ where: { withdrawalId, status: CS.REQUESTED }, data: { status: CS.AVAILABLE, withdrawalId: null } });
    return refused.count;
  });
  if (!moved) return fail("Ce retrait vient d'être traité.");
  // Le RIB redonné à la prochaine demande : celui-ci ne sert plus.
  if (await eraseFile(w.ribKey)) await prisma.affiliateWithdrawal.update({ where: { id: w.id }, data: { ribKey: null, ribName: null } });
  for (const c of w.commissions) if (c.bailId) await syncBailCommissionSafely(c.bailId);
  await resolveTeamNotificationsSafely({ eventKeys: [withdrawalKey(withdrawalId)] });
  await log(w.affiliateId, "Retrait refusé", actor, `${euroText(w.amount)} : ${text}`);
  await queueAffiliateMail({ kind: "refuse", affiliateId: w.affiliateId, id: w.id });
  return done();
}

/** Sommes versées dans l'année, par professionnel, pour la déclaration des commissions (DAS2). */
export async function exportPaidByYear(year: number): Promise<{ name: string; csv: string }> {
  await admin();
  const y = Math.trunc(Number(year));
  const rows = (await prisma.affiliateWithdrawal.findMany({ where: { status: WS.PAID }, include: { affiliate: true } })).filter((w) => w.handledAt && parisDay(w.handledAt).startsWith(`${y}-`));
  const byPro = new Map<string, { pro: (typeof rows)[number]["affiliate"]; total: number; count: number }>();
  for (const w of rows) {
    const line = byPro.get(w.affiliateId) ?? { pro: w.affiliate, total: 0, count: 0 };
    byPro.set(w.affiliateId, { ...line, total: line.total + w.amount, count: line.count + 1 });
  }
  // Une cellule qui commence par = + - @ serait lue comme une formule par le tableur.
  const cell = (value: unknown) => `"${String(value ?? "").replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
  const lines = [["Société", "SIRET", "Métier", "Prénom", "Nom", "Adresse", "E-mail", "Nombre de virements", "Total versé TTC (€)"], ...[...byPro.values()].sort((a, b) => b.total - a.total).map(({ pro, total, count }) => [pro.company, pro.siret, pro.job, pro.firstName, pro.lastName, pro.address, pro.email, count, euros(total).toFixed(2).replace(".", ",")])];
  return { name: `commissions-versees-${y}.csv`, csv: `\uFEFF${lines.map((l) => l.map(cell).join(";")).join("\r\n")}` };
}
