import { inngest } from "@/lib/inngest/client";
import { runTeamChecks } from "@/lib/notifications/team-checks";
import { runTeamDigest } from "@/lib/notifications/team-digest";

/**
 * 9 h, du lundi au vendredi : un seul rendez-vous. D'abord la recherche de ce qui attend sans bouger (formulaires,
 * paiements, notaire, messagerie, dossiers bloqués), rangé dans la cloche sans alerte ; puis le récap (e-mail et une
 * alerte qui résume), seulement s'il reste des choses à faire.
 */
export const teamMorningDigest = inngest.createFunction(
  { id: "team-morning-digest" },
  { cron: "TZ=Europe/Paris 0 9 * * 1-5" },
  async ({ step }) => {
    await step.run("run-team-checks", () => runTeamChecks());
    return step.run("run-team-digest", () => runTeamDigest());
  },
);
