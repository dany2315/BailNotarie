/**
 * Pastille de l'adresse e-mail d'un client (fiche client, dossier) : ce qu'on sait de sa validité.
 * Sans import serveur : utilisé aussi par les composants du navigateur.
 *
 * Ordre de confiance : un rejet récent l'emporte (l'adresse ne marche plus), puis la preuve par le client lui-même
 * (code saisi ou lien ouvert), puis le retour de sa messagerie (e-mail remis).
 */
export type EmailDeliveryStatusValue = "DELIVERED" | "BOUNCED" | "SOFT_BOUNCED" | "COMPLAINED";

export type EmailStatusTone = "ok" | "info" | "warn" | "bad" | "none";

export interface EmailStatusView {
  tone: EmailStatusTone;
  label: string;
  /** Phrase d'explication (infobulle). */
  hint: string;
}

export interface EmailStatusInput {
  status?: EmailDeliveryStatusValue | null;
  eventAt?: Date | string | null;
  detail?: string | null;
  subject?: string | null;
  /** Preuve par le client : code saisi (« code ») ou lien reçu par e-mail ouvert (« link »). */
  verified?: "code" | "link" | null;
}

const day = (value: Date | string | null | undefined) =>
  value ? new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" }) : null;

export function describeEmailStatus(input: EmailStatusInput): EmailStatusView {
  const when = day(input.eventAt);
  const about = input.subject ? ` (« ${input.subject} »)` : "";

  if (input.status === "BOUNCED") {
    return {
      tone: "bad",
      label: "Adresse rejetée",
      hint: `L'e-mail${about} envoyé${when ? ` le ${when}` : ""} n'a pas pu être remis : ${input.detail || "l'adresse n'existe pas"}. Corrigez l'adresse, puis renvoyez le lien.`,
    };
  }
  if (input.status === "COMPLAINED") {
    return {
      tone: "warn",
      label: "Signalé comme indésirable",
      hint: `Le client a classé notre e-mail${about} en indésirable${when ? ` le ${when}` : ""}. L'adresse marche, mais nos e-mails risquent de finir dans ses indésirables.`,
    };
  }
  if (input.verified === "code") {
    return { tone: "ok", label: "Adresse vérifiée", hint: "Le client a saisi le code reçu sur cette adresse : elle marche." };
  }
  if (input.verified === "link") {
    return { tone: "ok", label: "Adresse vérifiée", hint: "Le client a ouvert le lien reçu sur cette adresse : elle marche." };
  }
  if (input.status === "DELIVERED") {
    return {
      tone: "info",
      label: "E-mail bien reçu",
      hint: `Sa messagerie a accepté l'e-mail${about}${when ? ` le ${when}` : ""}. Le client ne l'a pas encore ouvert (il peut être dans ses indésirables).`,
    };
  }
  if (input.status === "SOFT_BOUNCED") {
    return {
      tone: "warn",
      label: "Rejet passager",
      hint: `L'e-mail${about}${when ? ` du ${when}` : ""} n'est pas passé : ${input.detail || "messagerie du destinataire indisponible"}. L'adresse existe : un nouvel envoi plus tard peut passer.`,
    };
  }
  return {
    tone: "none",
    label: "Pas encore de retour",
    hint: "Aucun e-mail suivi vers cette adresse depuis la mise en place des retours de distribution (7 décembre 2026).",
  };
}
