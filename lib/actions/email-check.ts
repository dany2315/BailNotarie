"use server";

import { z } from "zod";
import { checkEmailInput, type EmailInputCheck } from "@/lib/email-check";

const schema = z.string().trim().max(254).email();

/**
 * Contrôle d'une adresse pendant la saisie (formulaires du site, de l'espace client et de l'équipe) : faute de frappe
 * probable et domaine qui ne reçoit pas d'e-mails. Rien n'est enregistré ni envoyé. Ouvert sans connexion (page
 * « Commencer ») : une simple question au DNS, mise en cache.
 */
export async function checkEmailAddress(email: string): Promise<EmailInputCheck | null> {
  const parsed = schema.safeParse(email);
  if (!parsed.success) return null;
  return checkEmailInput(parsed.data);
}
