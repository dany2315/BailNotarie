"use server";

import { contactFormSchema } from "@/lib/zod/contact";
import { NotificationType } from "@prisma/client";
import { triggerContactConfirmationEmail } from "@/lib/inngest/helpers";
import { notifyTeamSafely } from "@/lib/notifications/notify";

export async function sendMail(formData: unknown) {
  // Validation avec Zod
  const validated = contactFormSchema.parse(formData);
  try {
    // Confirmation par e-mail à la personne ; l'équipe est prévenue par une notification (plus d'e-mail interne).
    await Promise.all([
      triggerContactConfirmationEmail({
        email: validated.email,
        firstName: validated.firstName,
        lastName: validated.lastName,
        phone: validated.phone,
        message: validated.message,
      }),
      notifyTeamSafely({
        type: NotificationType.CONTACT_REQUEST,
        metadata: {
          name: [validated.firstName, validated.lastName].filter(Boolean).join(" ").trim() || null,
          phone: validated.phone || null,
          email: validated.email || null,
          excerpt: validated.message ? String(validated.message).replace(/\s+/g, " ").trim().slice(0, 140) : null,
        },
      }),
    ]);

    return { success: true };
  } catch (error) {
    console.error("Erreur lors du déclenchement des emails:", error);
    return { success: false, error: "Erreur lors de l'envoi de l'email." };
  }
}