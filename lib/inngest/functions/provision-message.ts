import { inngest } from "@/lib/inngest/client";
import { sendProvisionMessages } from "@/lib/notaire/provision-message";

/** Quelques minutes après l'assignation : message du notaire aux clients (prix du bail, provision, RIB à venir). */
export const sendNotaryProvisionMessage = inngest.createFunction(
  {
    id: "send-notary-provision-message",
    name: "Message du notaire : prix du bail et provision",
    concurrency: { key: "event.data.bailId", limit: 1 },
  },
  { event: "notaire/provision-message.schedule" },
  async ({ event, step }) => {
    await step.sleep("laisser-quelques-minutes", "5m");
    return step.run("envoyer-le-message", () => sendProvisionMessages(event.data.bailId, event.data.notaireId));
  },
);
