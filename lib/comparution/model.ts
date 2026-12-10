// Comparution de l'acte : types et libellés partagés par le serveur et l'écran du notaire (aucun accès à la base).

/** D'où vient une valeur : le notaire (ou l'équipe), une pièce lue, le client, ou une valeur par défaut. */
export type ValueSource = "MANUAL" | "AI" | "FORM" | "DEFAULT";

/** Une modification du champ, pour son historique (« 2 déc. · écrit par le client : « Jean » »). */
export interface FieldHistory {
  at: string;
  /** « Lu dans la pièce d'identité », « Écrit par le client », « Modifié par Me Durand ». */
  who: string;
  value: string | null;
}

export interface FieldValue {
  /** Valeur de la fiche (texte ; dates AAAA-MM-JJ, oui/non « true »/« false »). */
  value: string | null;
  source: ValueSource | null;
  /** Lue dans la pièce mais différente de la fiche (à signaler au notaire). */
  aiValue?: string | null;
  /** Valeur du client remplacée par la lecture de la pièce (« Garder « Jean » »). */
  previous?: string | null;
  history?: FieldHistory[];
}

export const PERSON_FIELDS = [
  "civility",
  "firstNames",
  "lastName",
  "birthName",
  "birthDate",
  "birthCity",
  "birthCountry",
  "nationality",
  "profession",
  "address",
  "familyStatus",
  "fiscalResident",
] as const;
export type PersonFieldKey = (typeof PERSON_FIELDS)[number];

/** Mariage, PACS, divorce ou veuvage : propres au foyer (une valeur pour le couple). */
export const HOUSEHOLD_FIELDS = [
  "unionPlace",
  "unionDate",
  "regime",
  "contractDate",
  "contractNotary",
  "regimeModified",
  "partnerName",
  "divorceCourt",
  "divorceDate",
] as const;
export type HouseholdFieldKey = (typeof HOUSEHOLD_FIELDS)[number];

export const COMPANY_FIELDS = [
  "legalName",
  "legalForm",
  "capital",
  "address",
  "siren",
  "rcsCity",
  "representative",
  "representativeRole",
] as const;
export type CompanyFieldKey = (typeof COMPANY_FIELDS)[number];

export type FieldScope = "person" | "household" | "company";

/** Désigne un champ de l'écran (clic sur un blanc de l'aperçu → le champ à remplir). */
export interface FieldRef {
  clientId: string;
  personId?: string;
  scope: FieldScope;
  key: string;
}

export const fieldDomId = (ref: FieldRef) => `cmp-${ref.clientId}-${ref.personId ?? ref.scope}-${ref.key}`;

export const FIELD_LABELS: Record<string, string> = {
  civility: "Civilité",
  firstNames: "Prénoms",
  lastName: "Nom",
  birthName: "Nom de naissance",
  birthDate: "Date de naissance",
  birthCity: "Ville de naissance",
  birthCountry: "Pays de naissance",
  nationality: "Nationalité",
  profession: "Profession",
  address: "Adresse",
  familyStatus: "Situation familiale",
  fiscalResident: "Résidence fiscale",
  unionPlace: "Lieu",
  unionDate: "Date",
  regime: "Régime",
  contractDate: "Date du contrat",
  contractNotary: "Notaire du contrat",
  regimeModified: "Régime modifié depuis",
  partnerName: "Conjoint",
  divorceCourt: "Tribunal",
  divorceDate: "Date du jugement",
  legalName: "Dénomination",
  legalForm: "Forme",
  capital: "Capital",
  siren: "SIREN",
  rcsCity: "Ville du RCS",
  representative: "Représentant",
  representativeRole: "Qualité du représentant",
};

/** Libellé du blanc dans l'aperçu et le Word (« [lieu du mariage] »). */
export const BLANK_LABELS: Record<string, string> = {
  civility: "civilité",
  firstNames: "prénoms",
  lastName: "nom",
  birthDate: "date de naissance",
  birthCity: "ville de naissance",
  birthCountry: "pays de naissance",
  nationality: "nationalité",
  profession: "profession",
  address: "adresse",
  familyStatus: "situation familiale",
  unionPlace: "lieu",
  unionDate: "date",
  regime: "régime",
  contractDate: "date du contrat",
  partnerName: "conjoint",
  divorceCourt: "tribunal",
  divorceDate: "date du jugement",
  legalName: "dénomination",
  legalForm: "forme de la société",
  capital: "capital",
  siren: "SIREN",
  rcsCity: "ville du RCS",
  representative: "représentant",
  representativeRole: "qualité du représentant",
};

export const FAMILY_STATUS_OPTIONS = [
  { value: "CELIBATAIRE", label: "Célibataire" },
  { value: "MARIE", label: "Marié(e)" },
  { value: "PACS", label: "Pacsé(e)" },
  { value: "DIVORCE", label: "Divorcé(e)" },
  { value: "VEUF", label: "Veuf / veuve" },
] as const;

export const MARRIAGE_REGIMES = [
  { value: "COMMUNAUTE_REDUITE", label: "Communauté réduite aux acquêts", phrase: "la communauté de biens réduite aux acquêts" },
  { value: "SEPARATION_DE_BIENS", label: "Séparation de biens", phrase: "la séparation de biens" },
  { value: "PARTICIPATION_AUX_AQUETS", label: "Participation aux acquêts", phrase: "la participation aux acquêts" },
  { value: "COMMUNAUTE_UNIVERSELLE", label: "Communauté universelle", phrase: "la communauté universelle" },
] as const;

export const PACS_REGIMES = [
  { value: "PACS_SEPARATION", label: "Séparation des patrimoines", phrase: "la séparation des patrimoines" },
  { value: "PACS_INDIVISION", label: "Indivision", phrase: "l'indivision" },
] as const;

export const REGIME_PHRASES: Record<string, string> = Object.fromEntries(
  [...MARRIAGE_REGIMES, ...PACS_REGIMES].map((r) => [r.value, r.phrase]),
);

/** Mariage sous la communauté légale : pas de contrat, donc pas de date de contrat à indiquer. */
export const needsContract = (regime: string | null | undefined) => !!regime && regime !== "COMMUNAUTE_REDUITE" && !regime.startsWith("PACS_");

export type ReadingStatus =
  /** Une pièce nécessaire manque : l'IA n'est pas appelée. */
  | "MISSING_DOCUMENTS"
  /** Clé OpenAI absente sur ce serveur. */
  | "NOT_CONFIGURED"
  /** Pièces trop lourdes pour une lecture. */
  | "TOO_LARGE"
  /** Pièces complètes, pas encore lues (ou modifiées depuis la dernière lecture). */
  | "TO_READ"
  | "RUNNING"
  | "SUCCEEDED"
  | "FAILED";

export interface ComparutionPiece {
  id: string;
  kind: string;
  /** « Pièce d'identité · Jean Dupont ». */
  label: string;
  mimeType: string | null;
}

export interface ComparutionPerson {
  id: string;
  name: string;
  fields: Record<PersonFieldKey, FieldValue>;
}

export interface ComparutionFoyer {
  clientId: string;
  /** Société (partie personne morale). */
  entrepriseId: string | null;
  role: "OWNER" | "TENANT";
  kind: "PERSONS" | "COMPANY";
  /** « Jean et Claire Dupont », « SCI Les Tilleuls ». */
  name: string;
  persons: ComparutionPerson[];
  household: Record<HouseholdFieldKey, FieldValue>;
  company: Record<CompanyFieldKey, FieldValue> | null;
  /** Société pas encore immatriculée (pas de Kbis). */
  companyPending: boolean;
  pieces: ComparutionPiece[];
  missingPieces: string[];
  reading: {
    status: ReadingStatus;
    /** Date de la lecture affichée (ISO). */
    at: string | null;
    error: string | null;
    /** Remarques du modèle (pièce expirée, mention illisible…). */
    notes: string[];
  };
}

export interface ComparutionState {
  assignmentId: string;
  address: string;
  commercial: boolean;
  /** Nom du fichier Word (« Comparution - DUPONT - MARTIN.docx »). */
  fileName: string;
  foyers: ComparutionFoyer[];
}

/* -------------------------------------------------------------------------- */
/*                                  Formats                                   */
/* -------------------------------------------------------------------------- */

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « 3 mars 1980 », « 1er juin 2010 » (date AAAA-MM-JJ). */
export function longDate(iso: string | null | undefined): string | null {
  const match = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const [, year, month, day] = match;
  const d = Number(day);
  const m = MONTHS[Number(month) - 1];
  if (!m || !d) return null;
  return `${d === 1 ? "1er" : d} ${m} ${year}`;
}

export function isoDate(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/** Comparaison sans accents ni casse ni ponctuation. */
export const sameText = (a: string | null | undefined, b: string | null | undefined) => {
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return norm(a ?? "") === norm(b ?? "");
};

export const upperName = (s: string) => s.toLocaleUpperCase("fr-FR");
