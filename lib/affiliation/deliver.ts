// Module serveur interne : écrit et envoie un e-mail de l'Espace Pro, avec les données lues à cet instant.
import { AffiliateCommissionStatus as CS, AffiliateStatus, AffiliateWithdrawalStatus as WS } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { resendSendEmail } from "@/lib/resend-rate-limited";
import { invitationMail, monthlyMail, paidMail, refusedMail, registeredMail, signedMail, stalledMail, welcomeMail } from "./emails";
import { euroText, frDay, monthName, parisMonth, proUrl, shortUrl, siteUrl } from "./format";
import { loadProData, referralName, REFERRAL_INCLUDE } from "./data";
import { reminderMessage } from "./types";
import type { AffiliateMail } from "./queue";

const TEAM = "BailNotarie <contact@bailnotarie.fr>";
/** Expéditeur « Agence Dupont, avec BailNotarie » : sans les caractères qui casseraient l'en-tête. */
const withUs = (company: string) => `"${company.replace(/["<>;\\\r\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60)}, avec BailNotarie" <contact@bailnotarie.fr>`;

export async function deliverAffiliateMail(mail: AffiliateMail): Promise<{ sent: boolean; why?: string }> {
  const pro = await prisma.affiliate.findUnique({ where: { id: mail.affiliateId } });
  if (!pro) return { sent: false, why: "compte introuvable" };
  const base = { firstName: pro.firstName, company: pro.company, space: `${siteUrl()}/pro/espace` };
  const send = async (content: { subject: string; react: React.ReactElement }, options: { to?: string; from?: string; replyTo?: string } = {}) => {
    const result = await resendSendEmail({ from: options.from ?? TEAM, to: options.to ?? pro.email, ...(options.replyTo ? { replyTo: options.replyTo } : {}), subject: content.subject, react: content.react });
    if (result?.error) throw new Error(result.error.message);
    return { sent: true };
  };
  const referral = () => prisma.affiliateReferral.findFirst({ where: { id: mail.id, affiliateId: pro.id }, include: REFERRAL_INCLUDE });

  switch (mail.kind) {
    case "invitation": {
      const ref = await referral();
      if (!ref?.email || ref.clientId || (pro.status !== AffiliateStatus.ACTIVE && pro.status !== AffiliateStatus.REVIEW)) return { sent: false, why: "invitation plus utile" };
      return send(invitationMail({ name: ref.name ?? "", company: pro.company, contact: `${pro.firstName} ${pro.lastName}`, link: proUrl(pro.code, ref.token) }), { to: ref.email, from: withUs(pro.company), replyTo: pro.email });
    }
    case "bienvenue":
      return send(welcomeMail(base, shortUrl(proUrl(pro.code)), { housing: euroText(pro.rateHousing), tier: euroText(pro.rateHousingTier), commercial: euroText(pro.rateCommercial) }));
    case "inscrit": {
      const ref = await referral();
      if (!ref || !pro.mailActivity) return { sent: false, why: "pas demandé" };
      return send(registeredMail(base, referralName(ref)));
    }
    case "signe": {
      const commission = await prisma.affiliateCommission.findUnique({ where: { bailId: mail.id ?? "" } });
      if (!commission || commission.affiliateId !== pro.id || commission.status === CS.CANCELLED || commission.status === CS.BLOCKED || !pro.mailActivity) return { sent: false, why: "commission non disponible" };
      const data = await loadProData(pro);
      return send(signedMail(base, {
        owner: commission.ownerName,
        amount: euroText(commission.amount),
        balance: euroText(Math.round(data.balance * 100)),
        signedHousing: data.signedHousing,
        housing: euroText(pro.rateHousing),
        tier: euroText(pro.rateHousingTier),
      }));
    }
    case "arret": {
      const ref = await referral();
      if (!ref || !pro.mailStalled) return { sent: false, why: "pas demandé" };
      const name = referralName(ref);
      const message = reminderMessage({ name, step: "dossier", link: proUrl(pro.code, ref.token) });
      return send(stalledMail(base, name, message.replace(/https?:\/\/(www\.)?/, ""), `https://wa.me/?text=${encodeURIComponent(message)}`));
    }
    case "verse":
    case "refuse": {
      const w = await prisma.affiliateWithdrawal.findFirst({ where: { id: mail.id, affiliateId: pro.id } });
      if (!w || w.status === WS.REQUESTED) return { sent: false, why: "retrait pas encore traité" };
      return send(w.status === WS.PAID
        ? paidMail(base, { amount: euroText(w.amount), account: w.ibanLast4, date: frDay(w.handledAt), invoice: w.invoiceName })
        : refusedMail(base, euroText(w.amount), w.reason ?? ""));
    }
    case "bilan": {
      const month = mail.id ?? "";
      const signed = (await prisma.affiliateCommission.findMany({ where: { affiliateId: pro.id, status: { not: CS.CANCELLED } }, select: { signedAt: true, amount: true } })).filter((c) => parisMonth(c.signedAt) === month);
      if (!signed.length || !pro.mailMonthly) return { sent: false, why: "rien ce mois-ci" };
      const data = await loadProData(pro);
      const waiting = data.leases.filter((l) => l.money === "a_venir").length;
      return send(monthlyMail(base, {
        month: monthName(new Date(`${month}-15T12:00:00Z`)),
        count: signed.length,
        total: euroText(signed.reduce((n, c) => n + c.amount, 0)),
        balance: euroText(Math.round(data.balance * 100)),
        coming: waiting ? `${euroText(Math.round(data.coming * 100))} si ${waiting > 1 ? `les ${waiting} dossiers en cours sont signés` : "le dossier en cours est signé"}` : null,
      }));
    }
  }
}

