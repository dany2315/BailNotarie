// Module serveur interne (pas une action appelable depuis le navigateur).
//
// Une commission par bail signé et payé, pour le professionnel qui a amené le propriétaire. Tout passe par
// `syncBailCommission`, qu'on peut rappeler autant de fois qu'on veut sur le même bail.
import {
  AffiliateCommissionKind,
  AffiliateCommissionStatus as Status,
  AffiliateStatus,
  BailFamille,
  BailStatus,
  NotificationType,
  type Affiliate,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { HISTORICAL_PAYMENT_SELECT, PAID_WHERE, isBailPaid } from "@/lib/payments/paid";
import { NAMED_CLIENT, clientName } from "./format";
import { notifyTeamSafely } from "@/lib/notifications/notify";
import { queueAffiliateMail } from "./queue";
import { TIER_AFTER } from "./types";

type Db = PrismaClient | Prisma.TransactionClient;

/** Motif d'une annulation automatique : la commission revient si le bail est de nouveau signé. */
export const NOT_SIGNED = "Le bail n'est plus signé.";
export const commissionReviewKey = (bailId: string) => `AFF_COMMISSION:${bailId}`;
export const SUSPENDED_REASON = "Le compte du professionnel est suspendu.";

const plain = (value: string | null | undefined) =>
  (value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
const phoneKey = (value: string | null | undefined) => (value ?? "").replace(/\D/g, "").slice(-9);
const sirenOf = (value: string | null | undefined) => (value ?? "").replace(/\D/g, "").slice(0, 9);
const mailKey = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();

type OwnerIdentity = {
  persons: Array<{ firstName: string | null; lastName: string | null; email: string | null; phone: string | null }>;
  entreprise: { legalName: string; email: string; phone: string | null; siren: string | null; registration: string; representativeName: string | null } | null;
};
type ProIdentity = Pick<Affiliate, "email" | "phone" | "firstName" | "lastName" | "siren" | "directors">;

/** Le propriétaire ressemble au professionnel : l'équipe doit regarder avant de payer. */
export function sameOwnerReason(pro: ProIdentity, owner: OwnerIdentity): string | null {
  const company = owner.entreprise;
  const siren = company ? sirenOf(company.siren || company.registration) : "";
  if (siren.length === 9 && siren === pro.siren) return "Le propriétaire est la société du professionnel.";
  const emails = [...owner.persons.map((p) => p.email), company?.email].map(mailKey).filter(Boolean);
  if (emails.includes(mailKey(pro.email))) return "Le propriétaire a la même adresse e-mail que le professionnel.";
  const phones = [...owner.persons.map((p) => p.phone), company?.phone].map(phoneKey).filter((p) => p.length === 9);
  if (phones.includes(phoneKey(pro.phone))) return "Le propriétaire a le même numéro de téléphone que le professionnel.";
  const last = plain(pro.lastName);
  if (last && owner.persons.some((p) => plain(p.lastName) === last)) return "Le propriétaire porte le même nom de famille que le professionnel.";
  const words = (value: string) => plain(value).split(" ").filter(Boolean);
  const covers = (full: string, first: string | null, name: string | null) => {
    const wanted = [...words(first ?? ""), ...words(name ?? "")];
    return !!plain(name) && !!plain(first) && wanted.every((w) => words(full).includes(w));
  };
  if (pro.directors.some((d) => owner.persons.some((p) => covers(d, p.firstName, p.lastName)))) return "Le propriétaire est un dirigeant de la société du professionnel.";
  if (company?.representativeName) {
    if (covers(company.representativeName, pro.firstName, pro.lastName)) return "Le professionnel représente la société propriétaire.";
    if (pro.directors.some((d) => plain(d) && plain(d) === plain(company.representativeName))) return "Un même dirigeant représente les deux sociétés.";
  }
  return null;
}

export const housingRate = (pro: Pick<Affiliate, "rateHousing" | "rateHousingTier">, alreadySigned: number) =>
  alreadySigned >= TIER_AFTER ? pro.rateHousingTier : pro.rateHousing;

export async function syncBailCommission(bailId: string, db: Db = prisma): Promise<"created" | "restored" | "cancelled" | "flagged" | "none"> {
  const bail = await db.bail.findUnique({
    where: { id: bailId },
    select: {
      status: true,
      bailFamily: true,
      paidAt: true,
      historicalPayment: HISTORICAL_PAYMENT_SELECT,
      commission: true,
      property: { select: { owner: { select: { ...NAMED_CLIENT, referral: { include: { affiliate: true } } } } } },
    },
  });
  if (!bail) return "none";
  const current = bail.commission;

  // Bail plus signé : ce qui n'est pas parti s'annule ; ce qui est dans un retrait est signalé à l'équipe.
  if (current && bail.status !== BailStatus.SIGNED && bail.status !== BailStatus.TERMINATED) {
    const cancelled = await db.affiliateCommission.updateMany({
      where: { id: current.id, status: { in: [Status.AVAILABLE, Status.BLOCKED] } },
      data: { status: Status.CANCELLED, reason: NOT_SIGNED },
    });
    if (cancelled.count) return "cancelled";
    const flagged = await db.affiliateCommission.updateMany({
      where: { id: current.id, status: { in: [Status.REQUESTED, Status.PAID] }, OR: [{ reason: null }, { reason: { not: NOT_SIGNED } }] },
      data: { reason: NOT_SIGNED },
    });
    return flagged.count ? "flagged" : "none";
  }
  if (bail.status !== BailStatus.SIGNED || !isBailPaid(bail)) return "none";

  const owner = bail.property.owner;
  const referral = owner.referral;

  if (current) {
    if (current.reason !== NOT_SIGNED) return "none";
    if (current.status !== Status.CANCELLED) {
      await db.affiliateCommission.updateMany({ where: { id: current.id }, data: { reason: null } });
      return "restored";
    }
    const pro = referral?.affiliate;
    if (!pro || pro.id !== current.affiliateId || pro.status === AffiliateStatus.REFUSED) return "none";
    const reason = pro.status === AffiliateStatus.SUSPENDED ? SUSPENDED_REASON : current.reviewedAt ? null : sameOwnerReason(pro, owner);
    await db.affiliateCommission.updateMany({
      where: { id: current.id, status: Status.CANCELLED },
      data: { status: reason ? Status.BLOCKED : Status.AVAILABLE, reason },
    });
    return "restored";
  }

  if (!referral || referral.affiliate.status === AffiliateStatus.REFUSED) return "none";
  const pro = referral.affiliate;
  const commercial = bail.bailFamily === BailFamille.COMMERCIAL;
  const before = commercial
    ? 0
    : await db.affiliateCommission.count({ where: { affiliateId: pro.id, kind: AffiliateCommissionKind.HABITATION, status: { not: Status.CANCELLED } } });
  const reason = pro.status === AffiliateStatus.SUSPENDED ? SUSPENDED_REASON : sameOwnerReason(pro, owner);
  // skipDuplicates : deux appels au même instant ne font qu'une commission, sans erreur dans la transaction.
  const created = await db.affiliateCommission.createMany({
    data: [{
      affiliateId: pro.id,
      referralId: referral.id,
      bailId,
      kind: commercial ? AffiliateCommissionKind.COMMERCIAL : AffiliateCommissionKind.HABITATION,
      amount: commercial ? pro.rateCommercial : housingRate(pro, before),
      status: reason ? Status.BLOCKED : Status.AVAILABLE,
      reason,
      ownerName: clientName(owner),
    }],
    skipDuplicates: true,
  });
  if (!created.count) return "none";
  if (!reason && pro.mailActivity) await queueAffiliateMail({ kind: "signe", affiliateId: pro.id, id: bailId });
  if (reason && reason !== SUSPENDED_REASON) {
    await notifyTeamSafely({
      type: NotificationType.AFFILIATE_TO_REVIEW,
      targetType: "AFFILIATE",
      targetId: pro.id,
      eventKey: commissionReviewKey(bailId),
      dedupe: true,
      metadata: { commission: true, company: pro.company, reason },
    });
  }
  return "created";
}

/** L'affiliation ne doit jamais empêcher un notaire de signer ni un paiement de passer : l'erreur est notée, le contrôle quotidien rattrape. */
export async function syncBailCommissionSafely(bailId: string, db: Db = prisma) {
  try {
    await syncBailCommission(bailId, db);
  } catch (error) {
    console.error("[affiliation] commission non mise à jour", bailId, error);
  }
}

/** Rattrapage : baux signés et payés sans commission, commissions dont le bail n'est plus signé. */
export async function syncAllCommissions(affiliateId?: string) {
  const mine = affiliateId ? { affiliateId } : {};
  const bails = await prisma.bail.findMany({
    where: {
      OR: [
        { status: BailStatus.SIGNED, commission: null, property: { owner: { referral: { is: { ...mine, affiliate: { status: { not: AffiliateStatus.REFUSED } } } } } }, AND: [PAID_WHERE] },
        { status: BailStatus.SIGNED, commission: { is: { ...mine, reason: NOT_SIGNED } } },
        { status: { notIn: [BailStatus.SIGNED, BailStatus.TERMINATED] }, commission: { is: { ...mine, status: { not: Status.CANCELLED } } } },
      ],
    },
    select: { id: true },
    orderBy: { updatedAt: "asc" },
    take: 500,
  });
  for (const bail of bails) await syncBailCommissionSafely(bail.id);
  return bails.length;
}
