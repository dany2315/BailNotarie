// Module serveur interne : lien du professionnel, invitations et rattachement des propriétaires.
import { randomInt } from "crypto";
import { AffiliateStatus, type Affiliate } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parisDay } from "./format";
import { queueAffiliateMail } from "./queue";
import type { Via } from "./types";

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const randomKey = (length: number) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export const newReferralToken = () => randomKey(8);

/** « Agence Dupont » → « agence-dupont », avec une fin au hasard si le lien est déjà pris. */
export async function newAffiliateCode(company: string) {
  const base = company.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "") || "pro";
  const taken = await prisma.affiliate.findUnique({ where: { code: base }, select: { id: true } });
  return taken ? `${base}-${randomKey(4)}` : base;
}

const LINK_OPEN = [AffiliateStatus.ACTIVE, AffiliateStatus.REVIEW];

export type SharedLink = { affiliate: Affiliate; referral: { id: string; openedAt: Date | null; clientId: string | null; via: string } | null };

/** Le professionnel d'un lien partagé, s'il marche encore. Un jeton inconnu laisse le lien général. */
export async function findSharedLink(code: string, token?: string | null): Promise<SharedLink | null> {
  if (!/^[a-z0-9-]{2,40}$/.test(code)) return null;
  const affiliate = await prisma.affiliate.findFirst({ where: { code, status: { in: LINK_OPEN } } });
  if (!affiliate) return null;
  const referral = token
    ? await prisma.affiliateReferral.findFirst({ where: { token, affiliateId: affiliate.id }, select: { id: true, openedAt: true, clientId: true, via: true } })
    : null;
  return { affiliate, referral };
}

const VIAS: Via[] = ["whatsapp", "email", "qr", "affichette"];
export const readVia = (value: unknown): Via => (VIAS.includes(value as Via) ? (value as Via) : "lien");

/** Une ouverture du lien : un compteur par jour et par canal, rien sur le visiteur. */
export async function recordOpen(link: SharedLink, via: Via) {
  const channel = link.referral && via === "lien" ? readVia(link.referral.via) : via;
  const key = { affiliateId: link.affiliate.id, day: parisDay(), via: channel };
  await prisma.affiliateLinkOpen.upsert({ where: { affiliateId_day_via: key }, create: { ...key, count: 1 }, update: { count: { increment: 1 } } });
  if (link.referral && !link.referral.openedAt) {
    await prisma.affiliateReferral.updateMany({ where: { id: link.referral.id, openedAt: null }, data: { openedAt: new Date() } });
  }
}

/**
 * Le propriétaire vient d'ouvrir son dossier (fiche créée à l'instant) : on le rattache au professionnel dont il a
 * suivi le lien, sinon au premier qui l'a invité à cette adresse. Un propriétaire n'a qu'un professionnel.
 */
export async function attachNewOwner(input: { clientId: string; email: string; code?: string | null; token?: string | null; via?: string | null }) {
  const email = input.email.trim().toLowerCase();
  const link = input.code ? await findSharedLink(input.code, input.token) : null;
  const byEmail = await prisma.affiliateReferral.findFirst({
    where: { clientId: null, email, affiliate: { status: { in: LINK_OPEN } }, ...(link ? { affiliateId: link.affiliate.id } : {}) },
    orderBy: { createdAt: "asc" },
    select: { id: true, affiliateId: true, openedAt: true },
  });
  const affiliateId = link?.affiliate.id ?? byEmail?.affiliateId;
  if (!affiliateId) return null;

  const now = new Date();
  // Le lien personnel d'abord ; déjà utilisé par quelqu'un d'autre, il vaut comme lien général.
  const waiting = link?.referral && !link.referral.clientId ? link.referral : byEmail;
  let referralId: string | null = null;
  if (waiting) {
    const claimed = await prisma.affiliateReferral.updateMany({
      where: { id: waiting.id, clientId: null },
      data: { clientId: input.clientId, email, registeredAt: now, openedAt: waiting.openedAt ?? (link ? now : null) },
    });
    if (claimed.count) referralId = waiting.id;
  }
  if (!referralId) {
    const created = await prisma.affiliateReferral.create({
      data: { affiliateId, clientId: input.clientId, email, via: readVia(input.via), token: newReferralToken(), openedAt: now, registeredAt: now },
      select: { id: true },
    });
    referralId = created.id;
  }
  await queueAffiliateMail({ kind: "inscrit", affiliateId, id: referralId });
  return referralId;
}
