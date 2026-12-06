import { inngest } from "@/lib/inngest/client";
import { resendSendEmail } from "@/lib/resend-rate-limited";
import MailConfirmation from "@/emails/mail-Confirmation";

export const sendContactConfirmationEmail = inngest.createFunction(
  { id: "send-contact-confirmation-email" },
  { event: "email/contact.confirmation" },
  async ({ event, step }) => {
    await step.run("send-confirmation-email", async () => {
      await resendSendEmail({
        from: "BailNotarie – Équipe <contact@bailnotarie.fr>",
        to: event.data.email,
        subject: `Bien reçu${event.data.firstName ? `, ${event.data.firstName}` : ""} : on vous rappelle sous 24 h ouvrées`,
        react: MailConfirmation({
          firstName: event.data.firstName,
          lastName: event.data.lastName,
          email: event.data.email,
          phone: event.data.phone,
          message: event.data.message,
        }),
      });
    });
  }
);
