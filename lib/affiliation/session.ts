// Module serveur interne : le professionnel connecté.
import { cache } from "react";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";

export const getCurrentAffiliate = cache(async () => {
  const user = await getCurrentUser();
  if (!user || user.role !== Role.UTILISATEUR) return null;
  return prisma.affiliate.findUnique({ where: { userId: user.id } });
});

/** Cette adresse a-t-elle un Espace Pro ? Une adresse ne sert qu'à un seul espace. */
export async function isProEmail(email: string) {
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() }, select: { affiliate: { select: { id: true } } } });
  return !!user?.affiliate;
}
export const PRO_EMAIL_MESSAGE = "Cette adresse sert déjà pour un Espace Pro. Prenez une autre adresse e-mail pour votre dossier de propriétaire.";
