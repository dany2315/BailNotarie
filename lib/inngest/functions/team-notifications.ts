import { inngest } from "@/lib/inngest/client";
import { runTeamChecks } from "@/lib/notifications/team-checks";
import { runTeamDigest } from "@/lib/notifications/team-digest";

/** 8 h 45, du lundi au vendredi : repère ce qui attend sans bouger (formulaires, paiements, notaire, messagerie, dossiers bloqués). */
export const teamMorningChecks = inngest.createFunction(
  { id: "team-morning-checks" },
  { cron: "TZ=Europe/Paris 45 8 * * 1-5" },
  async ({ step }) => step.run("run-team-checks", () => runTeamChecks()),
);

/** 9 h, du lundi au vendredi : récap du matin (le seul e-mail de l'équipe), seulement s'il reste des choses à faire. */
export const teamMorningDigest = inngest.createFunction(
  { id: "team-morning-digest" },
  { cron: "TZ=Europe/Paris 0 9 * * 1-5" },
  async ({ step }) => step.run("run-team-digest", () => runTeamDigest()),
);
