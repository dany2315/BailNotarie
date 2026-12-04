/**
 * Notification aux administrateurs quand le notaire fait avancer un dossier depuis son espace
 * (clients contactés, provision reçue, bail signé, dossier arrêté, ou retour à une étape précédente).
 * Texte commun à la cloche, à la page des notifications et à l'e-mail : pas d'import serveur ici.
 */
export interface NotaireStepMetadata {
  byNotaire?: boolean;
  notaireName?: string | null;
  propertyLabel?: string | null;
  oldStatus?: string;
  newStatus?: string;
}

const STEP_LABELS: Record<string, string> = {
  CLIENT_CONTACTED: "clients contactés",
  PROVISION_RECEIVED: "provision reçue",
  SIGNED: "bail signé",
  DESISTE: "le client s'est désisté",
  CLASSE_SANS_SUITE: "dossier classé sans suite",
};

// Ordre des étapes chez le notaire : un statut plus bas que l'ancien est un retour en arrière.
const ORDER = ["READY_FOR_NOTARY", "CLIENT_CONTACTED", "PROVISION_RECEIVED", "SIGNED"];
const BACK_LABELS: Record<string, string> = {
  READY_FOR_NOTARY: "revenu à « À contacter »",
  CLIENT_CONTACTED: "revenu à « Clients contactés »",
  PROVISION_RECEIVED: "signature annulée, revenu à « Provision reçue »",
};

/** « Maître Lauret : provision reçue · 5 Cité Falguière 75015 Paris », ou null si ce n'est pas le notaire. */
export function notaireStepMessage(metadata: NotaireStepMetadata | null | undefined): string | null {
  if (!metadata?.byNotaire || !metadata.newStatus) return null;
  const who = metadata.notaireName ? `Maître ${metadata.notaireName}` : "Le notaire";
  const back = ORDER.indexOf(metadata.newStatus) >= 0 && ORDER.indexOf(metadata.newStatus) < ORDER.indexOf(metadata.oldStatus ?? "");
  const what = (back ? BACK_LABELS[metadata.newStatus] : STEP_LABELS[metadata.newStatus]) ?? "statut du dossier modifié";
  return `${who} : ${what}${metadata.propertyLabel ? ` · ${metadata.propertyLabel}` : ""}`;
}
