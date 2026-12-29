// Module serveur interne : tâches de fond de l'Espace Pro.
import { AffiliateCommissionStatus as CS, AffiliateStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { syncAllCommissions } from "./commissions";
import { REFERRAL_INCLUDE, referralState } from "./data";
import { DAY_MS, parisMonth } from "./format";
import { queueAffiliateMail } from "./queue";

const OPEN = [AffiliateStatus.ACTIVE, AffiliateStatus.REVIEW];

/** Chaque matin : commissions remises d'équerre, puis un seul e-mail par dossier arrêté depuis 15 jours. */
export async function runDailyAffiliation() {
  const synced = await syncAllCommissions();
  const waiting = await prisma.affiliateReferral.findMany({
    where: { clientId: { not: null }, stalledAt: null, registeredAt: { lt: new Date(Date.now() - 15 * DAY_MS) }, commissions: { none: {} }, affiliate: { status: { in: OPEN } } },
    include: { ...REFERRAL_INCLUDE, affiliate: { select: { mailStalled: true } } },
    take: 500,
  });
  let mails = 0;
  for (const ref of waiting) {
    if (!referralState(ref).stalled) continue;
    const claimed = await prisma.affiliateReferral.updateMany({ where: { id: ref.id, stalledAt: null }, data: { stalledAt: new Date() } });
    if (claimed.count && ref.affiliate.mailStalled && (await queueAffiliateMail({ kind: "arret", affiliateId: ref.affiliateId, id: ref.id }))) mails++;
  }
  return { synced, mails };
}

/** Le premier du mois : bilan du mois passé, seulement aux professionnels qui ont eu un bail signé. */
export async function runMonthlyAffiliation(now = new Date()) {
  const month = parisMonth(new Date(now.getTime() - 5 * DAY_MS));
  const signed = await prisma.affiliateCommission.findMany({
    where: { status: { not: CS.CANCELLED }, signedAt: { gte: new Date(now.getTime() - 45 * DAY_MS) }, affiliate: { mailMonthly: true, status: { in: OPEN } } },
    select: { affiliateId: true, signedAt: true },
  });
  const ids = [...new Set(signed.filter((c) => parisMonth(c.signedAt) === month).map((c) => c.affiliateId))];
  for (const affiliateId of ids) await queueAffiliateMail({ kind: "bilan", affiliateId, id: month });
  return { month, mails: ids.length };
}
