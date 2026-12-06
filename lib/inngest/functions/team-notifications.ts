import { inngest } from "@/lib/inngest/client";
import { runTeamChecks } from "@/lib/notifications/team-checks";
import { runTeamDigest } from "@/lib/notifications/team-digest";
import { runQuietCatchup } from "@/lib/notifications/quiet-catchup";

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

/**
 * Au début de chaque heure : rattrapage des heures calmes pour les appareils dont elles se terminent maintenant (une
 * alerte qui résume ce qui n'a pas sonné, rien s'il ne s'est rien passé). Les autres heures, la tâche s'arrête aussitôt.
 */
export const teamQuietCatchup = inngest.createFunction(
  { id: "team-quiet-catchup" },
  { cron: "TZ=Europe/Paris 0 * * * *" },
  async () => runQuietCatchup(),
);
