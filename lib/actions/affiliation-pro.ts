"use server";

import { AffiliateStatus, NotificationType, Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";
import { checkEmailInput } from "@/lib/email-check";
import { lookupCompany } from "@/lib/services/company-registry";
import { siretFromRegistration } from "@/lib/utils/company-registry";
import { createUserForClient } from "@/lib/utils/user-creation";
import { isValidPhoneNumberSafe } from "@/lib/utils/phone-validation";
import { notifyTeamSafely } from "@/lib/notifications/notify";
import { getEmailDeliveryStatuses } from "@/lib/email-status";
import { loadProData } from "@/lib/affiliation/data";
import { DAY_MS, frDay } from "@/lib/affiliation/format";
import { queueAffiliateMail } from "@/lib/affiliation/queue";
import { findSharedLink, newAffiliateCode, newReferralToken, readVia, recordOpen } from "@/lib/affiliation/referrals";
import { getCurrentAffiliate } from "@/lib/affiliation/session";
import { clearProSignup, markProSignup } from "@/lib/affiliation/signup";
import { TERMS_VERSION, type ProData } from "@/lib/affiliation/types";
import { linkProspectToAffiliate } from "@/lib/prospection/server";

type Fail = { success: false; error: string };
type Ok = { success: true };

const emailSchema = z.string().trim().toLowerCase().email().max(200);
const CLIENT_EMAIL = "Cette adresse sert déjà pour un bail. Prenez une autre adresse e-mail pour votre Espace Pro.";
const OFFLINE = "Reconnectez-vous pour continuer.";

/* ---------- Inscription ---------- */

/** Prépare le compte de connexion. Le code part ensuite par better-auth. */
export async function prepareProSignup(input: { email: string; confirmed?: boolean }): Promise<Ok | (Fail & { suggestion?: string })> {
  const parsed = emailSchema.safeParse(input?.email);
  if (!parsed.success) return { success: false, error: "Cette adresse e-mail n'est pas complète." };
  const email = parsed.data;
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) return { success: true };

  // Déjà client : le code part quand même, et le refus n'est dit qu'après, à la personne qui tient l'adresse.
  const known =
    (await prisma.person.findUnique({ where: { email }, select: { clientId: true } }))?.clientId ??
    (await prisma.entreprise.findUnique({ where: { email }, select: { clientId: true } }))?.clientId;
  if (known) {
    await createUserForClient(known).catch((error) => console.error("[pro] compte client non préparé", error));
    return { success: true };
  }

  const check = await checkEmailInput(email);
  if (check.domain === "no-mail-server") return { success: false, error: `Cette adresse ne peut pas recevoir d'e-mails : « ${email.split("@")[1]} » n'a pas de messagerie.`, suggestion: check.suggestion ?? undefined };
  if (check.suggestion && !input.confirmed) return { success: false, error: `Vouliez-vous dire ${check.suggestion} ?`, suggestion: check.suggestion };
  try {
    await prisma.user.create({ data: { email, role: Role.UTILISATEUR, emailVerified: false } });
  } catch (error: any) {
    if (error?.code !== "P2002") throw error;
  }
  return { success: true };
}

async function signupUser() {
  const session = await getCurrentUser();
  if (!session) return { error: OFFLINE } as const;
  const user = await prisma.user.findUnique({ where: { id: session.id }, select: { id: true, email: true, role: true, clientId: true, affiliate: { select: { id: true } } } });
  if (!user) return { error: OFFLINE } as const;
  if (user.affiliate) return { existing: true } as const;
  if (user.role !== Role.UTILISATEUR || user.clientId) return { error: CLIENT_EMAIL, refused: true } as const;
  // Fiche créée par l'équipe avec cette adresse, pas encore reliée au compte.
  const known = (await prisma.person.findUnique({ where: { email: user.email }, select: { id: true } })) ?? (await prisma.entreprise.findUnique({ where: { email: user.email }, select: { id: true } }));
  if (known) return { error: CLIENT_EMAIL, refused: true } as const;
  return { user } as const;
}

/** Juste après le code : cette adresse peut-elle ouvrir un Espace Pro ? */
export async function checkProSignup(): Promise<{ next: "siret" } | { next: "espace" } | { next: "refus"; error: string } | { next: "email"; error: string }> {
  const who = await signupUser();
  if ("existing" in who) return { next: "espace" };
  if ("error" in who) return who.refused ? { next: "refus", error: who.error! } : { next: "email", error: who.error! };
  await markProSignup(who.user.email);
  return { next: "siret" };
}

const taken = async (siret: string) => !!(await prisma.affiliate.findUnique({ where: { siret }, select: { id: true } }));
const TAKEN = "Cette société a déjà un Espace Pro. Connectez-vous avec l'adresse utilisée à l'inscription, ou écrivez-nous.";

export async function findProCompany(input: string): Promise<{ success: true; found: { name: string; address: string; form: string } | null } | Fail> {
  const who = await signupUser();
  if ("error" in who) return { success: false, error: who.error! };
  const siret = siretFromRegistration(input);
  if (!siret) return { success: false, error: "Ce numéro SIRET n'est pas correct. Vérifiez les 14 chiffres." };
  if (await taken(siret)) return { success: false, error: TAKEN };
  const result = await lookupCompany(siret);
  if (!result.found) return { success: true, found: null };
  const c = result.company;
  return { success: true, found: { name: c.tradeName && c.isIndividual ? c.tradeName : c.legalName, address: c.headOfficeAddress ?? "", form: c.legalFormLabel ?? "" } };
}

/** Immobilier, assurance, crédit et promotion immobilière. */
const REAL_ESTATE_NAF = /^(68|64|65|66|41\.?1)/;

const signupSchema = z.object({
  siret: z.string(),
  manual: z.object({ name: z.string().trim().max(150), address: z.string().trim().max(250) }).nullish(),
  first: z.string().trim().min(1, "Indiquez votre prénom et votre nom.").max(80),
  last: z.string().trim().min(1, "Indiquez votre prénom et votre nom.").max(80),
  phone: z.string().min(6, "Ce numéro de téléphone n'est pas complet.").max(30).refine(isValidPhoneNumberSafe, "Ce numéro de téléphone n'est pas complet."),
  job: z.string().trim().min(2, "Choisissez votre métier.").max(80),
  terms: z.literal(true, { message: "Acceptez les conditions générales pour ouvrir votre espace." }),
  prospect: z.string().max(60).nullish(),
});

export async function createProAccount(input: z.input<typeof signupSchema>): Promise<{ success: true; data: ProData } | Fail> {
  const who = await signupUser();
  if ("existing" in who) {
    const pro = await getCurrentAffiliate();
    return pro ? { success: true, data: await loadProData(pro) } : { success: false, error: OFFLINE };
  }
  if ("error" in who) return { success: false, error: who.error! };
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Vérifiez vos réponses." };
  const d = parsed.data;
  const siret = siretFromRegistration(d.siret);
  if (!siret) return { success: false, error: "Ce numéro SIRET n'est pas correct." };
  if (await taken(siret)) return { success: false, error: TAKEN };

  const result = await lookupCompany(siret);
  const c = result.found ? result.company : null;
  if (!c && (!d.manual?.name || !d.manual.address)) return { success: false, error: "Indiquez le nom et l'adresse de votre société." };
  const review = !c
    ? result.found === false && result.reason === "unavailable" ? "Le registre ne répondait pas à l'inscription : société pas encore vérifiée." : "Société introuvable au registre."
    : !c.isActive ? "La société est fermée au registre."
    : c.inLiquidation ? "La société est en liquidation."
    : !c.nafCode || !REAL_ESTATE_NAF.test(c.nafCode) ? `L'activité déclarée (${c.nafCode ?? "inconnue"}) n'est pas liée à l'immobilier.`
    : null;
  const company = c ? (c.tradeName && c.isIndividual ? c.tradeName : c.legalName) : d.manual!.name;

  const create = async () =>
    prisma.affiliate.create({
      data: {
        userId: who.user.id,
        code: await newAffiliateCode(company),
        status: review ? AffiliateStatus.REVIEW : AffiliateStatus.ACTIVE,
        statusReason: review,
        firstName: d.first,
        lastName: d.last,
        email: who.user.email,
        phone: d.phone,
        job: d.job,
        company,
        siren: siret.slice(0, 9),
        siret,
        legalForm: c?.legalFormLabel ?? null,
        nafCode: c?.nafCode ?? null,
        address: c?.headOfficeAddress ?? d.manual?.address ?? null,
        directors: c?.representatives.filter((r) => !r.isCompany).map((r) => r.name) ?? [],
        termsVersion: TERMS_VERSION,
        termsAcceptedAt: new Date(),
      },
    });
  let pro;
  try {
    pro = await create();
  } catch (error: any) {
    if (error?.code !== "P2002") throw error;
    // Double clic : le compte vient d'être créé. Sinon la société ou le lien a été pris à l'instant.
    pro = await prisma.affiliate.findUnique({ where: { userId: who.user.id } });
    if (!pro) {
      if (await taken(siret)) return { success: false, error: TAKEN };
      pro = await create();
    }
  }
  await Promise.all([
    prisma.user.update({ where: { id: who.user.id }, data: { name: `${d.first} ${d.last}`, emailVerified: true } }),
    clearProSignup(who.user.email),
  ]);
  await queueAffiliateMail({ kind: "bienvenue", affiliateId: pro.id });
  if (review) {
    await notifyTeamSafely({ type: NotificationType.AFFILIATE_TO_REVIEW, targetType: "AFFILIATE", targetId: pro.id, eventKey: `AFF_SIGNUP:${pro.id}`, dedupe: true, metadata: { company, reason: review } });
  }
  await linkProspectToAffiliate(pro, d.prospect ?? null).catch((error) => console.error("[prospection] inscription non reliée", error));
  return { success: true, data: await loadProData(pro) };
}

/* ---------- Partage ---------- */

const nameSchema = z.string().trim().min(1).max(80);
const DAILY_INVITES = 30;

async function openAccount() {
  const pro = await getCurrentAffiliate();
  if (!pro) return { error: OFFLINE } as const;
  if (pro.status === AffiliateStatus.SUSPENDED || pro.status === AffiliateStatus.REFUSED) return { error: "Votre compte est suspendu. Écrivez-nous pour en parler." } as const;
  return { pro } as const;
}

export async function inviteOwner(input: { name: string; email: string }): Promise<Ok | Fail> {
  const account = await openAccount();
  if ("error" in account) return { success: false, error: account.error! };
  const { pro } = account;
  const name = nameSchema.safeParse(input?.name);
  if (!name.success) return { success: false, error: "Indiquez le nom du propriétaire." };
  const parsed = emailSchema.safeParse(input?.email);
  if (!parsed.success) return { success: false, error: "Cette adresse e-mail n'est pas complète." };
  const email = parsed.data;
  if (email === pro.email) return { success: false, error: "C'est votre propre adresse. Vos biens ne donnent pas droit à une commission." };

  const before = await prisma.affiliateReferral.findFirst({ where: { affiliateId: pro.id, email }, select: { invitedAt: true, createdAt: true, clientId: true } });
  if (before) return { success: false, error: before.clientId ? "Ce propriétaire est déjà inscrit avec votre lien." : `Vous avez déjà invité cette adresse le ${frDay(before.invitedAt ?? before.createdAt)}. Relancez plutôt cette personne depuis « Mes propriétaires ».` };
  const today = await prisma.affiliateReferral.count({ where: { affiliateId: pro.id, via: "email", createdAt: { gt: new Date(Date.now() - DAY_MS) } } });
  if (today >= DAILY_INVITES) return { success: false, error: `Vous avez envoyé ${DAILY_INVITES} invitations aujourd'hui. Vous pourrez continuer demain, ou partager votre lien par WhatsApp.` };
  const [check, statuses] = await Promise.all([checkEmailInput(email), getEmailDeliveryStatuses([email])]);
  const status = statuses.get(email)?.status;
  if (check.domain === "no-mail-server" || status === "BOUNCED" || status === "COMPLAINED") return { success: false, error: "Cette adresse ne reçoit pas nos e-mails. Vérifiez-la, ou envoyez votre lien par WhatsApp." };

  const referral = await prisma.affiliateReferral.create({ data: { affiliateId: pro.id, name: name.data, email, via: "email", token: newReferralToken(), invitedAt: new Date() }, select: { id: true } });
  if (!(await queueAffiliateMail({ kind: "invitation", affiliateId: pro.id, id: referral.id }))) {
    await prisma.affiliateReferral.delete({ where: { id: referral.id } });
    return { success: false, error: "L'invitation n'est pas partie. Réessayez dans un instant." };
  }
  revalidatePath("/pro/espace", "layout");
  return { success: true };
}

/** Lien personnel envoyé par WhatsApp. Le jeton vient du navigateur : WhatsApp doit s'ouvrir sans attendre le serveur. */
export async function trackWhatsapp(input: { name: string; token: string }): Promise<Ok | Fail> {
  const account = await openAccount();
  if ("error" in account) return { success: false, error: account.error! };
  const name = nameSchema.safeParse(input?.name);
  if (!name.success || !/^[a-z0-9]{8}$/.test(String(input?.token))) return { success: false, error: "Indiquez le nom du propriétaire." };
  await prisma.affiliateReferral.createMany({ data: [{ affiliateId: account.pro.id, name: name.data, via: "whatsapp", token: input.token, invitedAt: new Date() }], skipDuplicates: true });
  revalidatePath("/pro/espace", "layout");
  return { success: true };
}

/** Le professionnel vient de relancer ce propriétaire : la suggestion disparaît. */
export async function markNudged(referralId: string) {
  const pro = await getCurrentAffiliate();
  if (!pro) return;
  await prisma.affiliateReferral.updateMany({ where: { id: String(referralId), affiliateId: pro.id }, data: { nudgedAt: new Date() } });
  revalidatePath("/pro/espace", "layout");
}

export async function markCelebrated() {
  const pro = await getCurrentAffiliate();
  if (!pro) return;
  await prisma.affiliate.update({ where: { id: pro.id }, data: { celebratedAt: new Date() } });
  revalidatePath("/pro/espace", "layout");
}

const MAIL_FIELDS = { activity: "mailActivity", stalled: "mailStalled", monthly: "mailMonthly" } as const;
export async function setProMail(key: keyof typeof MAIL_FIELDS, on: boolean): Promise<Ok | Fail> {
  const pro = await getCurrentAffiliate();
  if (!pro) return { success: false, error: OFFLINE };
  if (!Object.hasOwn(MAIL_FIELDS, key)) return { success: false, error: "Réglage inconnu." };
  await prisma.affiliate.update({ where: { id: pro.id }, data: { [MAIL_FIELDS[key]]: on === true } });
  revalidatePath("/pro/espace", "layout");
  return { success: true };
}

/** Ouverture d'un lien partagé, comptée quand la page s'affiche vraiment (les robots d'aperçu n'exécutent pas la page). */
export async function trackLinkOpen(input: { code: string; token?: string | null; via?: string | null }) {
  try {
    const link = await findSharedLink(String(input?.code ?? ""), input?.token ? String(input.token).slice(0, 40) : null);
    if (link) await recordOpen(link, readVia(input?.via));
  } catch (error) {
    console.error("[affiliation] ouverture non comptée", error);
  }
}
