// Module serveur interne : inscription à l'Espace Pro commencée mais pas finie. La personne est connectée sans espace ;
// sans ce repère, sa prochaine connexion lui ouvrirait un dossier de propriétaire.
import { prisma } from "@/lib/prisma";

const key = (email: string) => `pro-signup-${email.trim().toLowerCase()}`;
const YEAR_MS = 365 * 24 * 3600 * 1000;

export async function markProSignup(email: string) {
  const expiresAt = new Date(Date.now() + YEAR_MS);
  await prisma.verification.upsert({ where: { identifier: key(email) }, create: { identifier: key(email), value: "1", expiresAt }, update: { expiresAt } });
}
export async function hasProSignup(email: string) {
  return !!(await prisma.verification.findFirst({ where: { identifier: key(email), expiresAt: { gt: new Date() } }, select: { id: true } }));
}
export async function clearProSignup(email: string) {
  await prisma.verification.deleteMany({ where: { identifier: key(email) } });
}
