import { inngest } from "@/lib/inngest/client";
import { deliverAffiliateMail } from "@/lib/affiliation/deliver";
import { runDailyAffiliation, runMonthlyAffiliation } from "@/lib/affiliation/routines";
import type { AffiliateMail } from "@/lib/affiliation/queue";

/** E-mails de l'Espace Pro. Courte attente : l'enregistrement qui les déclenche peut être encore en cours. */
export const sendAffiliateMail = inngest.createFunction(
  { id: "affiliation-mail" },
  { event: "affiliation/mail.send" },
  async ({ event, step }) => {
    await step.sleep("attendre-enregistrement", "10s");
    return step.run("envoyer", () => deliverAffiliateMail(event.data as AffiliateMail));
  },
);

export const affiliationDaily = inngest.createFunction(
  { id: "affiliation-daily" },
  { cron: "TZ=Europe/Paris 0 10 * * *" },
  async ({ step }) => step.run("verifier", () => runDailyAffiliation()),
);

export const affiliationMonthly = inngest.createFunction(
  { id: "affiliation-monthly" },
  { cron: "TZ=Europe/Paris 0 9 1 * *" },
  async ({ step }) => step.run("bilans", () => runMonthlyAffiliation()),
);
