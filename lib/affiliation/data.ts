// Module serveur interne : tout ce que l'Espace Pro et l'équipe affichent, lu en base.
import { AffiliateCommissionStatus as CS, AffiliateStatus, AffiliateWithdrawalStatus as WS, BailFamille, BailStatus, type Affiliate } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatRegistrationNumber } from "@/lib/utils/company-registry";
import { decryptIban } from "./iban-cipher";
import { NOT_SIGNED, SUSPENDED_REASON, housingRate } from "./commissions";
import { DAY_MS, NAMED_CLIENT, clientEmail, clientName, euros, frDay, monthName, parisMonth, proUrl, shortUrl } from "./format";
import { formatIban, type AdminCheck, type AdminPro, type AdminWithdrawal, type Lease, type MoneyStatus, type Owner, type ProData, type Step, type Via, type Withdrawal } from "./types";

const STOPPED: BailStatus[] = [BailStatus.TERMINATED, BailStatus.DESISTE, BailStatus.CLASSE_SANS_SUITE];
/** Le propriétaire n'a plus rien à faire de son côté. */
const OWNER_DONE: BailStatus[] = [BailStatus.AWAITING_TENANT_FORM, BailStatus.PENDING_VALIDATION, BailStatus.READY_FOR_NOTARY, BailStatus.CLIENT_CONTACTED, BailStatus.PROVISION_RECEIVED];
export const STALLED_DAYS = 15;

const MONEY: Record<CS, MoneyStatus> = { AVAILABLE: "disponible", BLOCKED: "a_verifier", REQUESTED: "demande", PAID: "verse", CANCELLED: "annule" };

export const REFERRAL_INCLUDE = {
  commissions: { orderBy: { signedAt: "desc" as const } },
  client: {
    select: {
      ...NAMED_CLIENT,
      id: true,
      intakeLinks: { where: { target: "OWNER" as const }, select: { lastOpenedAt: true, submittedAt: true } },
      ownedProperties: { select: { bails: { select: { id: true, status: true, bailFamily: true, createdAt: true, updatedAt: true }, orderBy: { createdAt: "desc" as const } } } },
    },
  },
} as const;

const loadReferrals = (affiliateId: string) =>
  prisma.affiliateReferral.findMany({ where: { affiliateId }, orderBy: { createdAt: "desc" }, include: REFERRAL_INCLUDE });
export type ReferralRow = Awaited<ReturnType<typeof loadReferrals>>[number];

const latest = (...dates: Array<Date | null | undefined>) => {
  const list = dates.filter((d): d is Date => !!d).map((d) => d.getTime());
  return list.length ? new Date(Math.max(...list)) : null;
};

/** Où en est un propriétaire, déduit de ses dossiers. */
export function referralState(ref: ReferralRow) {
  const bails = ref.client?.ownedProperties.flatMap((p) => p.bails) ?? [];
  const gained = ref.commissions.filter((c) => c.status !== CS.CANCELLED);
  const signed = bails.filter((b) => b.status === BailStatus.SIGNED);
  const open = bails.filter((b) => b.status !== BailStatus.SIGNED && !STOPPED.includes(b.status));
  let step: Step;
  if (!ref.clientId && gained.length === 0) step = "invite";
  else if (gained.length || signed.length) step = "signe";
  else if (open.length) step = "dossier";
  else if (bails.length) step = "sans_suite";
  else step = "inscrit";
  const complete = open.length > 0 && open.every((b) => OWNER_DONE.includes(b.status));
  const activity = latest(ref.registeredAt, ...bails.map((b) => b.updatedAt), ...(ref.client?.intakeLinks.flatMap((l) => [l.lastOpenedAt, l.submittedAt]) ?? []));
  const idleDays = activity ? Math.floor((Date.now() - activity.getTime()) / DAY_MS) : 0;
  const waiting = (step === "inscrit" || step === "dossier") && !complete;
  return { bails, open, step, complete, idleDays, stalled: waiting && idleDays >= STALLED_DAYS };
}
export const referralName = (ref: Pick<ReferralRow, "client" | "name" | "email" | "commissions">) => {
  const name = ref.client ? clientName(ref.client) : null;
  // Tant que le propriétaire n'a pas donné son nom, celui tapé par le professionnel est plus parlant que l'adresse.
  return (name && !name.includes("@") ? name : ref.name) || name || ref.commissions[0]?.ownerName || ref.email || "Propriétaire";
};

function toOwner(ref: ReferralRow, pro: Affiliate, nextHousing: () => number, forTeam: boolean): Owner {
  const state = referralState(ref);
  const signedIds = new Set(ref.commissions.map((c) => c.bailId));
  const leases: Lease[] = [
    ...ref.commissions.map((c): Lease => ({ id: c.id, kind: c.kind === "COMMERCIAL" ? "commercial" : "habitation", amount: euros(c.amount), money: MONEY[c.status], date: frDay(c.signedAt) })),
    ...state.open.filter((b) => !signedIds.has(b.id)).map((b): Lease => {
      const commercial = b.bailFamily === BailFamille.COMMERCIAL;
      return { id: b.id, kind: commercial ? "commercial" : "habitation", amount: euros(commercial ? pro.rateCommercial : housingRate(pro, nextHousing())), money: "a_venir", date: "" };
    }),
  ];
  const since =
    state.step === "invite" ? ref.invitedAt ?? ref.createdAt
    : state.step === "signe" ? ref.commissions.find((c) => c.status !== CS.CANCELLED)?.signedAt ?? state.bails[0]?.updatedAt
    : state.step === "dossier" ? state.open[0]?.createdAt
    : state.step === "sans_suite" ? state.bails[0]?.updatedAt
    : ref.registeredAt ?? ref.createdAt;
  return {
    id: ref.id,
    name: referralName(ref),
    email: (ref.client ? clientEmail(ref.client) : "") || ref.email || "",
    step: state.step,
    since: frDay(since),
    leases,
    complete: state.complete,
    nudge: state.stalled && !ref.nudgedAt ? (state.step === "inscrit" ? `Inscrit, mais son dossier n'est pas commencé depuis ${state.idleDays} jours.` : `Son dossier n'a pas bougé depuis ${state.idleDays} jours.`) : undefined,
    via: ref.via as Via,
    opened: ref.openedAt ? frDay(ref.openedAt) : undefined,
    link: shortUrl(proUrl(pro.code, ref.token)),
    ...(forTeam && ref.clientId ? { clientId: ref.clientId } : {}),
  };
}

export async function loadProData(pro: Affiliate, forTeam = false): Promise<ProData> {
  const [referrals, orphans, withdrawals, opens] = await Promise.all([
    loadReferrals(pro.id),
    prisma.affiliateCommission.findMany({ where: { affiliateId: pro.id, referralId: null }, orderBy: { signedAt: "desc" } }),
    prisma.affiliateWithdrawal.findMany({ where: { affiliateId: pro.id }, orderBy: { createdAt: "desc" } }),
    prisma.affiliateLinkOpen.groupBy({ by: ["via"], where: { affiliateId: pro.id }, _sum: { count: true } }),
  ]);
  const commissions = [...referrals.flatMap((r) => r.commissions), ...orphans];
  const alive = commissions.filter((c) => c.status !== CS.CANCELLED);
  const signedHousing = alive.filter((c) => c.kind === "HABITATION").length;
  let coming = signedHousing;
  const owners = referrals.map((ref) => toOwner(ref, pro, () => coming++, forTeam));
  const when = new Map(commissions.map((c) => [c.id, c.signedAt.getTime()]));
  const leases = [
    ...owners.flatMap((o) => o.leases.map((l) => ({ ...l, owner: o.name }))),
    ...orphans.map((c) => ({ id: c.id, kind: c.kind === "COMMERCIAL" ? ("commercial" as const) : ("habitation" as const), amount: euros(c.amount), money: MONEY[c.status], date: frDay(c.signedAt), owner: c.ownerName })),
  ].sort((a, b) => (when.get(b.id) ?? 0) - (when.get(a.id) ?? 0));
  const sum = (status: MoneyStatus) => leases.filter((l) => l.money === status).reduce((n, l) => n + l.amount, 0);
  const month = alive.filter((c) => parisMonth(c.signedAt) === parisMonth());
  const news = alive.filter((c) => c.status === CS.AVAILABLE && (!pro.celebratedAt || c.signedAt > pro.celebratedAt)).sort((a, b) => b.signedAt.getTime() - a.signedAt.getTime())[0];
  const count = (via: string) => opens.find((o) => o.via === via)?._sum.count ?? 0;
  const url = proUrl(pro.code);

  return {
    pro: {
      id: pro.id,
      company: pro.company,
      firstName: pro.firstName,
      lastName: pro.lastName,
      email: pro.email,
      phone: pro.phone,
      siret: formatRegistrationNumber(pro.siret),
      address: pro.address ?? "",
      job: pro.job,
      link: shortUrl(url),
      url,
      opens: opens.reduce((n, o) => n + (o._sum.count ?? 0), 0),
      opensBy: { whatsapp: count("whatsapp"), email: count("email"), qr: count("qr"), affichette: count("affichette") },
      mails: { activity: pro.mailActivity, stalled: pro.mailStalled, monthly: pro.mailMonthly },
    },
    owners,
    leases,
    balance: sum("disponible"),
    coming: sum("a_venir"),
    requested: sum("demande"),
    paid: sum("verse"),
    signedCount: alive.length,
    signedHousing,
    rates: { habitation: euros(pro.rateHousing), palier: euros(pro.rateHousingTier), commercial: euros(pro.rateCommercial) },
    suspended: pro.status === AffiliateStatus.SUSPENDED || pro.status === AffiliateStatus.REFUSED,
    companyPending: pro.status === AffiliateStatus.REVIEW,
    beneficiary: !!pro.beneficiarySince,
    account: pro.ibanLast4 ?? "",
    withdrawals: withdrawals.map((w): Withdrawal => ({
      id: w.id,
      amount: euros(w.amount),
      status: w.status === WS.PAID ? "verse" : w.status === WS.REFUSED ? "refuse" : "demande",
      reason: w.reason ?? undefined,
      date: frDay(w.status === WS.REQUESTED ? w.createdAt : w.handledAt ?? w.createdAt),
      account: w.ibanLast4,
      ...(forTeam ? { invoiceName: w.invoiceName } : {}),
    })),
    fresh: owners.length === 0 && commissions.length === 0,
    month: { label: monthName(), count: month.length, total: euros(month.reduce((n, c) => n + c.amount, 0)) },
    celebration: news ? { name: news.ownerName, amount: euros(news.amount) } : null,
  };
}

/* ---------- Équipe ---------- */

export const ADMIN_STATUS: Record<AffiliateStatus, AdminPro["status"]> = { ACTIVE: "actif", REVIEW: "verifier", SUSPENDED: "suspendu", REFUSED: "refuse" };

export async function loadAdminPros(): Promise<AdminPro[]> {
  const [pros, money] = await Promise.all([
    prisma.affiliate.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { referrals: true } } } }),
    prisma.affiliateCommission.groupBy({ by: ["affiliateId", "status"], _sum: { amount: true }, _count: true }),
  ]);
  return pros.map((pro) => {
    const rows = money.filter((m) => m.affiliateId === pro.id);
    const total = (...statuses: CS[]) => euros(rows.filter((r) => statuses.includes(r.status)).reduce((n, r) => n + (r._sum.amount ?? 0), 0));
    return {
      id: pro.id,
      company: pro.company,
      contact: `${pro.firstName} ${pro.lastName}`,
      email: pro.email,
      job: pro.job,
      owners: pro._count.referrals,
      signed: rows.filter((r) => r.status !== CS.CANCELLED).reduce((n, r) => n + r._count, 0),
      due: total(CS.AVAILABLE, CS.REQUESTED),
      paid: total(CS.PAID),
      status: ADMIN_STATUS[pro.status],
      since: frDay(pro.createdAt),
    };
  });
}

export async function loadAdminWithdrawals(affiliateId?: string): Promise<AdminWithdrawal[]> {
  const rows = await prisma.affiliateWithdrawal.findMany({
    where: { status: WS.REQUESTED, ...(affiliateId ? { affiliateId } : {}) },
    orderBy: { createdAt: "asc" },
    include: { affiliate: true, commissions: { where: { reason: NOT_SIGNED }, select: { ownerName: true } } },
  });
  return rows.map((w) => {
    let iban = "";
    try {
      iban = w.ibanCipher ? formatIban(decryptIban(w.ibanCipher)) : "";
    } catch (error) {
      console.error("[affiliation] IBAN illisible", w.id, error);
    }
    return {
      id: w.id,
      proId: w.affiliateId,
      company: w.affiliate.company,
      amount: euros(w.amount),
      date: frDay(w.createdAt),
      invoiceName: w.invoiceName,
      ribName: w.ribKey ? w.ribName || "rib.pdf" : "",
      iban,
      beneficiary: !!w.affiliate.beneficiarySince,
      account: w.ibanLast4,
      problem: w.commissions.length ? `Le bail de ${w.commissions.map((c) => c.ownerName).join(", ")} n'est plus signé. Refusez ce retrait : le solde sera recalculé.` : "",
    };
  });
}

export async function loadAdminChecks(): Promise<AdminCheck[]> {
  const [commissions, signups] = await Promise.all([
    prisma.affiliateCommission.findMany({
      where: { OR: [{ status: CS.BLOCKED, reason: { not: SUSPENDED_REASON } }, { status: CS.PAID, reason: NOT_SIGNED }] },
      orderBy: { createdAt: "asc" },
      include: { affiliate: true, referral: { include: { client: { select: NAMED_CLIENT } } } },
    }),
    prisma.affiliate.findMany({ where: { status: AffiliateStatus.REVIEW }, orderBy: { createdAt: "asc" } }),
  ]);
  return [
    ...commissions.map((c): AdminCheck => {
      const client = c.referral?.client;
      const phone = client?.entreprise?.phone ?? client?.persons.find((p) => p.phone)?.phone ?? "";
      const paid = c.status === CS.PAID;
      return {
        id: c.id,
        type: "commission",
        kind: paid ? "Commission déjà versée" : "Commission bloquée",
        title: `${c.affiliate.company}, ${euros(c.amount)} €`,
        reason: paid ? "Déjà versée, mais le bail n'est plus signé." : c.reason ?? "À vérifier",
        left: ["Professionnel", `${c.affiliate.firstName} ${c.affiliate.lastName}`, c.affiliate.phone],
        right: ["Propriétaire", c.ownerName, phone],
        yes: paid ? "Laisser tel quel" : "Accepter la commission",
        no: paid ? "" : "Refuser",
      };
    }),
    ...signups.map((p): AdminCheck => ({
      id: p.id,
      type: "inscription",
      kind: "Inscription à vérifier",
      title: p.company,
      reason: p.statusReason ?? "Société à vérifier.",
      left: ["Métier choisi", p.job, `${p.firstName} ${p.lastName}`],
      right: ["Société", p.nafCode ? `Activité ${p.nafCode}` : "Introuvable au registre", `SIRET ${formatRegistrationNumber(p.siret)}`],
      yes: "Accepter l'inscription",
      no: "Refuser",
    })),
  ];
}
