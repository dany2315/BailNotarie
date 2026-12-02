/**
 * Questions « Installations du logement » : les réponses du propriétaire qui disent quels diagnostics
 * il doit fournir. Mêmes règles partout : formulaire du propriétaire (/commencer, lien d'intake),
 * création d'un bien dans l'espace client, demande de complément, modifications de l'équipe, et
 * contrôle des diagnostics (lib/diagnostics/assess.ts).
 *
 * Logement (loi du 6 juillet 1989, art. 3-3) : DPE et état des risques (ERP) toujours ; électricité et gaz
 * si l'installation a plus de 15 ans ; plomb (CREP) si construit avant 1949. Local commercial : DPE, ERP,
 * et dossier amiante (DTA) si le permis de construire date d'avant juillet 1997.
 *
 * Dans les formulaires, chaque réponse vaut « yes », « no » ou « » (pas encore répondu).
 */

export type YesNoAnswer = "yes" | "no" | "";

export const YES_NO_OPTIONS = [
  { value: "yes", label: "Oui" },
  { value: "no", label: "Non" },
] as const;

/** Les questions, telles qu'elles sont posées au propriétaire (sans texte d'aide). */
export const INSTALLATION_QUESTIONS = {
  electricity: "L'installation électrique a-t-elle plus de 15 ans ?",
  hasGas: "Le logement a-t-il une installation de gaz ?",
  gasOld: "L'installation de gaz a-t-elle plus de 15 ans ?",
  before1949: "Le logement a-t-il été construit avant 1949 ?",
  permit1997: "Le permis de construire du local date-t-il d'avant juillet 1997 ?",
} as const;

/** Champs du formulaire (mêmes noms dans le formulaire du propriétaire et les demandes de complément). */
export const INSTALLATION_FORM_FIELDS = {
  electricity: "propertyElectricityOver15Years",
  hasGas: "propertyHasGas",
  gasOld: "propertyGasOver15Years",
  before1949: "propertyBuiltBefore1949",
  permit1997: "propertyPermitBefore1997",
} as const;
export type InstallationQuestion = keyof typeof INSTALLATION_FORM_FIELDS;
export const INSTALLATION_PATHS = Object.values(INSTALLATION_FORM_FIELDS);

/** Réponses enregistrées sur le bien (null = pas encore répondu, ou question sans objet). */
export interface InstallationAnswers {
  electricityOver15Years: boolean | null;
  hasGasInstallation: boolean | null;
  gasOver15Years: boolean | null;
  builtBefore1949: boolean | null;
  permitBefore1997: boolean | null;
}

export const yesNoToBool = (value: unknown): boolean | null =>
  value === "yes" || value === true ? true : value === "no" || value === false ? false : null;
export const boolToYesNo = (value: boolean | null | undefined): YesNoAnswer => (value === true ? "yes" : value === false ? "no" : "");

/** L'époque de construction ne dit pas si le logement date d'avant 1949 : la question est posée. */
export const asksBuiltBefore1949 = (period: unknown) => period === "FROM_1946_TO_1970";

/** Construit avant 1949 ? D'après l'époque, sinon la réponse du propriétaire ; null si on ne sait pas. */
export function builtBefore1949From(period: unknown, answer: boolean | null | undefined): boolean | null {
  if (period === "BEFORE_1946") return true;
  if (period === "FROM_1946_TO_1970") return answer ?? null;
  if (typeof period === "string" && period) return false;
  return answer ?? null;
}

/** Questions à afficher, selon les réponses déjà données (gaz : la 2e seulement si oui). */
export function visibleInstallationQuestions(
  values: Record<string, unknown>,
  options: { commercial: boolean; period?: unknown },
): InstallationQuestion[] {
  if (options.commercial) return ["permit1997"];
  const out: InstallationQuestion[] = ["electricity", "hasGas"];
  if (values[INSTALLATION_FORM_FIELDS.hasGas] === "yes") out.push("gasOld");
  if (asksBuiltBefore1949(options.period)) out.push("before1949");
  return out;
}

const MISSING_MESSAGES: Record<InstallationQuestion, string> = {
  electricity: "Indiquez si l'installation électrique a plus de 15 ans",
  hasGas: "Indiquez si le logement a une installation de gaz",
  gasOld: "Indiquez si l'installation de gaz a plus de 15 ans",
  before1949: "Indiquez si le logement a été construit avant 1949",
  permit1997: "Indiquez si le permis de construire date d'avant juillet 1997",
};

/** Réponses qui manquent : { chemin du formulaire, message }. */
export function installationIssues(
  values: Record<string, unknown>,
  options: { commercial: boolean; period?: unknown },
): Array<{ path: string; message: string }> {
  return visibleInstallationQuestions(values, options)
    .filter((question) => yesNoToBool(values[INSTALLATION_FORM_FIELDS[question]]) === null)
    .map((question) => ({ path: INSTALLATION_FORM_FIELDS[question], message: MISSING_MESSAGES[question] }));
}

/**
 * Réponses du formulaire → colonnes du bien. Une question sans objet (gaz absent, époque qui tranche)
 * est enregistrée vide. Ne renvoie rien si aucune question n'a de réponse (rien à écrire).
 */
export function installationsFromForm(
  values: Record<string, unknown>,
  options: { commercial: boolean; period?: unknown },
): InstallationAnswers | null {
  const get = (question: InstallationQuestion) => yesNoToBool(values[INSTALLATION_FORM_FIELDS[question]]);
  if (options.commercial) {
    const permit = get("permit1997");
    if (permit === null) return null;
    return { electricityOver15Years: null, hasGasInstallation: null, gasOver15Years: null, builtBefore1949: null, permitBefore1997: permit };
  }
  const electricity = get("electricity");
  const hasGas = get("hasGas");
  const before1949 = asksBuiltBefore1949(options.period) ? get("before1949") : null;
  if (electricity === null && hasGas === null && before1949 === null) return null;
  return {
    electricityOver15Years: electricity,
    hasGasInstallation: hasGas,
    gasOver15Years: hasGas === true ? get("gasOld") : null,
    builtBefore1949: before1949,
    permitBefore1997: null,
  };
}

/** Colonnes du bien → réponses du formulaire. */
export function installationsToForm(property: Partial<InstallationAnswers> | null | undefined): {
  propertyElectricityOver15Years: YesNoAnswer;
  propertyHasGas: YesNoAnswer;
  propertyGasOver15Years: YesNoAnswer;
  propertyBuiltBefore1949: YesNoAnswer;
  propertyPermitBefore1997: YesNoAnswer;
} {
  return {
    propertyElectricityOver15Years: boolToYesNo(property?.electricityOver15Years),
    propertyHasGas: boolToYesNo(property?.hasGasInstallation),
    propertyGasOver15Years: boolToYesNo(property?.gasOver15Years),
    propertyBuiltBefore1949: boolToYesNo(property?.builtBefore1949),
    propertyPermitBefore1997: boolToYesNo(property?.permitBefore1997),
  };
}

export interface RequiredDiagnostic {
  id: "dpe" | "erp" | "plomb" | "electricite" | "gaz" | "amiante";
  label: string;
}

export const ERP_URL = "https://errial.georisques.gouv.fr/";

/**
 * Diagnostics à fournir d'après les réponses (liste montrée au propriétaire au moment d'envoyer ses
 * diagnostics). Une réponse manquante n'ajoute rien : la question est posée avant.
 */
export function requiredDiagnostics(values: Record<string, unknown>, options: { commercial: boolean; period?: unknown }): RequiredDiagnostic[] {
  const out: RequiredDiagnostic[] = [
    { id: "dpe", label: "Diagnostic de performance énergétique (DPE)" },
    { id: "erp", label: "État des risques (ERP), de moins de 6 mois" },
  ];
  const get = (question: InstallationQuestion) => yesNoToBool(values[INSTALLATION_FORM_FIELDS[question]]);
  if (options.commercial) {
    if (get("permit1997") === true) out.push({ id: "amiante", label: "Dossier technique amiante (DTA)" });
    return out;
  }
  if (builtBefore1949From(options.period, get("before1949")) === true) out.push({ id: "plomb", label: "Constat de risque d'exposition au plomb (CREP)" });
  if (get("electricity") === true) out.push({ id: "electricite", label: "Diagnostic électricité, de moins de 6 ans" });
  if (get("hasGas") === true && get("gasOld") === true) out.push({ id: "gaz", label: "Diagnostic gaz, de moins de 6 ans" });
  return out;
}

/** « déclaré par le propriétaire le 02/12/2026 » / « indiqué par l'équipe le … » (sans date si inconnue). */
export function declarationSource(by: string | null | undefined, at: Date | string | null | undefined): string {
  const date = at ? new Date(at) : null;
  const day = date && !Number.isNaN(date.getTime())
    ? ` le ${date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Paris" })}`
    : "";
  return by === "TEAM" ? `indiqué par l'équipe${day}` : `déclaré par le propriétaire${day}`;
}

/**
 * Réponses en une ligne, pour l'équipe et le notaire : « Électricité : plus de 15 ans · Gaz : aucun ».
 * null si aucune réponse.
 */
export function installationsSummary(answers: Partial<InstallationAnswers> | null | undefined, options: { commercial: boolean; period?: unknown }): string | null {
  if (!answers) return null;
  const parts: string[] = [];
  const age = (value: boolean | null | undefined) => (value === true ? "plus de 15 ans" : value === false ? "moins de 15 ans" : "?");
  if (options.commercial) {
    if (answers.permitBefore1997 != null) parts.push(`Permis de construire ${answers.permitBefore1997 ? "d'avant" : "de"} juillet 1997${answers.permitBefore1997 ? "" : " ou après"}`);
  } else {
    if (answers.electricityOver15Years != null) parts.push(`Électricité : ${age(answers.electricityOver15Years)}`);
    if (answers.hasGasInstallation === false) parts.push("Gaz : aucun");
    else if (answers.hasGasInstallation === true) parts.push(`Gaz : ${age(answers.gasOver15Years)}`);
    if (asksBuiltBefore1949(options.period) && answers.builtBefore1949 != null) parts.push(answers.builtBefore1949 ? "Construit avant 1949" : "Construit en 1949 ou après");
  }
  return parts.length ? parts.join(" · ") : null;
}
