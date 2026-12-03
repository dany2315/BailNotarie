/**
 * Demandes de complément (pièces et informations) : libellés et textes partagés par l'e-mail,
 * l'aperçu de l'équipe et l'espace client (mêmes mots partout). Fonctions pures.
 */

export const COMPLEMENT_REASONS = ["MISSING", "ILLEGIBLE", "EXPIRED", "WRONG_DOCUMENT", "INCOMPLETE", "WRONG_VALUE", "TO_CONFIRM"] as const;
export type ComplementReasonValue = (typeof COMPLEMENT_REASONS)[number];
export type ComplementItemKindValue = "DOCUMENT" | "FIELD";

/** Motifs qu'on choisit pour une pièce déjà reçue (une pièce absente est simplement « manquante »). */
export const REDO_REASONS: ComplementReasonValue[] = ["ILLEGIBLE", "EXPIRED", "WRONG_DOCUMENT", "INCOMPLETE"];

/** Motifs d'une information déjà renseignée (une information vide est simplement « manquante »). */
export const FIELD_REDO_REASONS: ComplementReasonValue[] = ["WRONG_VALUE", "TO_CONFIRM"];

/** Motif, en un mot (pastilles de l'équipe et du client). */
export const REASON_LABELS: Record<ComplementReasonValue, string> = {
  MISSING: "Manquante",
  ILLEGIBLE: "Illisible",
  EXPIRED: "Expirée",
  WRONG_DOCUMENT: "Mauvais document",
  INCOMPLETE: "Incomplète",
  WRONG_VALUE: "À corriger",
  TO_CONFIRM: "À confirmer",
};

/** Motif expliqué au client, en une phrase simple. */
export const REASON_SENTENCES: Record<ComplementReasonValue, string> = {
  MISSING: "Nous ne l'avons pas encore reçue.",
  ILLEGIBLE: "Le fichier reçu est illisible.",
  EXPIRED: "La pièce reçue n'est plus valable.",
  WRONG_DOCUMENT: "Le fichier reçu ne correspond pas à cette pièce.",
  INCOMPLETE: "Il manque une partie du document (pages, recto ou verso).",
  WRONG_VALUE: "L'information indiquée semble inexacte : merci de la corriger.",
  TO_CONFIRM: "Merci de vérifier cette information et de la confirmer.",
};

/**
 * Questions dont la réponse change les pièces à demander : installations (diagnostics), époque de construction
 * (plomb), situation familiale (contrat de mariage, PACS), régime du bien (règlement de copropriété), société
 * (Kbis), location précédente (justificatifs). Le client y répond avant de voir les pièces.
 */
export const DOCUMENT_QUESTIONS: readonly string[] = [
  "person.family",
  "company.identity",
  "property.legalStatus",
  "property.category",
  "property.installations",
  "bail.rentRules",
];

export function decidesDocuments(question?: string | null) {
  return !!question && DOCUMENT_QUESTIONS.includes(question);
}

/** Motif expliqué au client : une information n'est pas « reçue » comme une pièce. */
export function reasonSentence(reason: ComplementReasonValue, kind: ComplementItemKindValue = "DOCUMENT", question?: string | null) {
  if (kind === "FIELD" && reason === "MISSING" && decidesDocuments(question)) {
    return "Commencez par répondre : vos réponses nous disent quels documents vous demander.";
  }
  if (kind === "FIELD" && reason === "MISSING") return "Cette information manque dans votre dossier.";
  return REASON_SENTENCES[reason];
}

/** Message proposé par défaut, modifiable par l'équipe dans l'aperçu. */
export const DEFAULT_COMPLEMENT_MESSAGE =
  "Votre dossier est presque prêt : il ne nous manque que les pièces ci-dessous. Vous pouvez les envoyer en quelques minutes depuis votre espace, une photo nette prise au téléphone suffit.";

/** Message par défaut quand la demande contient des informations à compléter. */
export const DEFAULT_COMPLEMENT_FIELDS_MESSAGE =
  "Votre dossier est presque prêt : il ne nous manque que les éléments ci-dessous. Vous pouvez les compléter en quelques minutes depuis votre espace.";

export function defaultComplementMessage(hasFields: boolean) {
  return hasFields ? DEFAULT_COMPLEMENT_FIELDS_MESSAGE : DEFAULT_COMPLEMENT_MESSAGE;
}

/**
 * Message des relances et des pièces redemandées : il reste juste quel que soit le nombre de pièces
 * encore attendues (le message du premier envoi, lui, peut ne plus l'être).
 */
export const REMINDER_COMPLEMENT_MESSAGE =
  "Tout le reste de votre dossier avance : il ne nous manque plus que les pièces ci-dessous. Vous ne les avez pas sous la main ? Répondez à cet e-mail, nous vous aidons à les obtenir.";

export const REMINDER_COMPLEMENT_FIELDS_MESSAGE =
  "Tout le reste de votre dossier avance : il ne nous manque plus que les éléments ci-dessous. Une question ? Répondez à cet e-mail, nous vous aidons.";

/** « 2 pièces et 1 information », « 3 informations », « 1 pièce ». */
export function complementCountLabel(items: Array<{ kind?: ComplementItemKindValue | string | null }>) {
  const fields = items.filter((item) => item.kind === "FIELD").length;
  const pieces = items.length - fields;
  const parts = [
    pieces > 0 ? `${pieces} pièce${pieces > 1 ? "s" : ""}` : null,
    fields > 0 ? `${fields} information${fields > 1 ? "s" : ""}` : null,
  ].filter(Boolean);
  return parts.join(" et ") || "0 pièce";
}

export const COMPLEMENT_MESSAGE_MAX = 1500;
export const COMPLEMENT_NOTE_MAX = 500;

export interface ComplementEmailItem {
  label: string;
  reason: ComplementReasonValue;
  note?: string | null;
  /** Pièce (par défaut) ou information. */
  kind?: ComplementItemKindValue;
  /** Information : la question posée (celles qui décident des pièces passent en premier). */
  question?: string | null;
}

export interface ComplementEmailInput {
  name: string;
  address: string;
  message?: string | null;
  items: ComplementEmailItem[];
  /** Relance : la demande a déjà été envoyée au moins une fois. */
  reminder?: boolean;
}

/** Contenu de l'e-mail, utilisé tel quel par le modèle d'e-mail et par l'aperçu de l'équipe. */
export function complementEmailContent(input: ComplementEmailInput) {
  const count = input.items.length;
  const hasFields = input.items.some((item) => item.kind === "FIELD");
  const what = complementCountLabel(input.items);
  const firstName = input.name?.trim();
  return {
    subject: input.reminder
      ? `${firstName ? `${firstName}, votre` : "Votre"} dossier n'attend plus que ${what}`
      : `Plus que ${what} pour finaliser votre dossier`,
    preview: input.reminder
      ? `Il ne manque plus que ${what} pour finaliser votre dossier. Besoin d'aide ? Répondez à cet e-mail.`
      : `${input.items.map((item) => item.label).slice(0, 3).join(", ")} : quelques minutes suffisent.`,
    /** Titre de l'e-mail. */
    title: input.reminder ? `Il ne manque plus que ${what}` : `Plus que ${what} pour finaliser votre dossier`,
    greeting: `Bonjour${input.name ? ` ${input.name}` : ""},`,
    context: `Dossier : ${input.address}`,
    message:
      (input.message ?? "").trim() ||
      (input.reminder ? (hasFields ? REMINDER_COMPLEMENT_FIELDS_MESSAGE : REMINDER_COMPLEMENT_MESSAGE) : defaultComplementMessage(hasFields)),
    // Les questions qui décident des pièces d'abord : le client y répond, puis envoie ses documents.
    items: [...input.items]
      .sort((a, b) => Number(decidesDocuments(b.kind === "FIELD" ? b.question : null)) - Number(decidesDocuments(a.kind === "FIELD" ? a.question : null)))
      .map((item) => ({
        label: item.label,
        reason: REASON_LABELS[item.reason],
        detail: [reasonSentence(item.reason, item.kind, item.question), item.note?.trim()].filter(Boolean).join(" "),
      })),
    button: hasFields ? "Compléter mon dossier" : count > 1 ? "Envoyer mes pièces" : "Envoyer ma pièce",
    outro: "Vous pouvez aussi répondre à cet e-mail si vous avez une question.",
  };
}

/** Lien de la demande : il ouvre la bonne page de l'espace, après connexion si besoin. */
export function complementRequestPath(requestId: string) {
  return `/client/demande/${requestId}`;
}

type TargetIds = { personId?: string | null; entrepriseId?: string | null; clientId?: string | null; propertyId?: string | null; bailId?: string | null };

/** Clé d'une pièce attendue : type + rattachement (la même dans la fiche et dans la fenêtre de demande). */
export function complementKey(kind: string, target: TargetIds) {
  const [field, id] = target.personId
    ? ["person", target.personId]
    : target.entrepriseId
      ? ["entreprise", target.entrepriseId]
      : target.clientId
        ? ["client", target.clientId]
        : target.propertyId
          ? ["property", target.propertyId]
          : ["bail", target.bailId ?? ""];
  return `${kind}:${field}:${id}`;
}

/** Clé d'une information : question + rattachement. */
export function fieldComplementKey(question: string, target: TargetIds) {
  return complementKey(`field:${question}`, target);
}

/** Préfixe du `fieldKey` d'une pièce qui vise un diagnostic précis (« diag:electricite »). */
export const DIAGNOSTIC_FIELD_PREFIX = "diag:";
/** Diagnostic ajouté de lui-même à la demande après une réponse du propriétaire (« auto:diag:gaz »). */
export const AUTO_DIAGNOSTIC_PREFIX = "auto:diag:";

/** Diagnostic visé par une ligne de demande (pièce « Diagnostics » demandée pour un diagnostic précis), sinon null. */
export function diagnosticOfItem(item: { kind?: string | null; fieldKey?: string | null }): string | null {
  if (item.kind === "FIELD" || !item.fieldKey) return null;
  if (item.fieldKey.startsWith(DIAGNOSTIC_FIELD_PREFIX)) return item.fieldKey.slice(DIAGNOSTIC_FIELD_PREFIX.length);
  if (item.fieldKey.startsWith(AUTO_DIAGNOSTIC_PREFIX)) return item.fieldKey.slice(AUTO_DIAGNOSTIC_PREFIX.length);
  return null;
}

/** Clé d'un diagnostic précis demandé (DPE, électricité…) : distincte de la pièce « Diagnostics » en général. */
export function diagnosticComplementKey(diagnostic: string, target: TargetIds) {
  return complementKey(`DIAGNOSTICS#${diagnostic}`, target);
}

/** Clé d'une ligne de demande, pièce ou information. */
export function complementItemKey(item: TargetIds & { kind?: string | null; documentKind?: string | null; fieldKey?: string | null }) {
  if (item.kind === "FIELD") return fieldComplementKey(item.fieldKey ?? "", item);
  const diagnostic = diagnosticOfItem(item);
  return diagnostic ? diagnosticComplementKey(diagnostic, item) : complementKey(item.documentKind ?? "", item);
}
