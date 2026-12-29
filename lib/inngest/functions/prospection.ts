import { inngest } from "@/lib/inngest/client";
import { planReminders, remind, type Reminder } from "@/lib/prospection/meetings";
import { sendDueBatch } from "@/lib/prospection/send";

/**
 * Départ des e-mails de prospection : au lancement d'une campagne, puis chaque jour ouvré à 9 h (11 h et 14 h
 * rattrapent un incident). Une seule exécution à la fois, dans la limite d'e-mails par jour des réglages.
 */
export const sendProspectionMails = inngest.createFunction(
  { id: "prospection-send", concurrency: { limit: 1 }, retries: 3 },
  [{ event: "prospection/send.requested" }, { cron: "TZ=Europe/Paris 0 9,11,14 * * 1-5" }],
  async ({ step }) => {
    let sent = 0;
    for (let i = 0; i < 600; i++) {
      const batch = await step.run(`serie-${i}`, () => sendDueBatch());
      sent += batch.sent;
      if (!batch.more) return { sent, why: batch.why };
    }
    return { sent };
  },
);

/** Chaque matin, les alertes des rendez-vous téléphoniques du jour. */
export const planProspectMeetings = inngest.createFunction(
  { id: "prospection-meetings", retries: 3 },
  { cron: "TZ=Europe/Paris 0 6 * * *" },
  async ({ step }) => ({ planned: await step.run("rendez-vous", () => planReminders()) }),
);

/** Dix minutes avant un rendez-vous. */
export const remindProspectMeeting = inngest.createFunction(
  { id: "prospection-meeting-reminder", retries: 3 },
  { event: "prospection/meeting.reminder" },
  async ({ event, step }) => step.run("alerte", () => remind(event.data as Reminder)),
);
