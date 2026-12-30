/**
 * Date de prise d'effet et jour de paiement du bail — règles communes (sans accès à la base, utilisables
 * dans le navigateur).
 *
 * Ces deux valeurs se demandent une fois le locataire connu. Sans locataire, le dossier s'enregistre et se
 * termine sans elles : elles restent VIDES, jamais remplacées par la date du jour, le premier du mois ou
 * une autre valeur d'attente. Dès qu'un locataire est indiqué (ou ajouté plus tard), les deux sont exigées
 * dans le même parcours.
 */

type MaybeDate = Date | string | null | undefined;

const day = (value: MaybeDate) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

/**
 * La date d'effet a-t-elle réellement été saisie ?
 *
 * Les brouillons créés avant ce fonctionnement portaient une date provisoire : le jour de leur création,
 * sans jour de paiement. Ces dates-là ne sont pas des saisies et ne sont pas présentées comme telles (elles
 * ne sont pas effacées de la base pour autant).
 */
export function effectiveDateGiven(bail: { effectiveDate?: MaybeDate; paymentDay?: number | null; createdAt?: MaybeDate; status?: string }): boolean {
  if (!bail.effectiveDate) return false;
  if (bail.paymentDay != null) return true;
  // Hors brouillon, la date a été validée par un formulaire envoyé.
  if (bail.status && bail.status !== "DRAFT") return true;
  return day(bail.effectiveDate) !== day(bail.createdAt);
}

/**
 * Une date de prise d'effet passée est acceptée : le locataire peut déjà occuper le logement et le bail en
 * cours être repris en bail notarié (décision de l'utilisateur du 30/12/2026, qui remplace le refus m2 du
 * 17/11/2026). Les formulaires affichent un avertissement ; seule une année manifestement fausse est refusée.
 */
export const EFFECTIVE_DATE_MIN_YEAR = 1950;
export const EFFECTIVE_DATE_INVALID = "La date de prise d'effet semble incorrecte : vérifiez l'année.";

/** Jour d'aujourd'hui en France, au format AAAA-MM-JJ (celui des champs de date). */
export function todayInFrance(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** La date de prise d'effet est-elle passée ? Aujourd'hui : non. Sert à avertir, jamais à refuser. */
export function effectiveDateInPast(value: MaybeDate, now: Date = new Date()): boolean {
  const given = day(value);
  return !!given && given < todayInFrance(now);
}

/**
 * Année manifestement fausse (« 0202 », « 1025 »…) ? Avec `previous` (la date déjà enregistrée), une date
 * inchangée passe toujours, pour ne jamais bloquer un dossier existant.
 */
export function effectiveDateInvalid(value: MaybeDate, previous?: MaybeDate): boolean {
  const given = day(value);
  if (!given) return false;
  if (previous !== undefined && given === day(previous)) return false;
  return given < `${EFFECTIVE_DATE_MIN_YEAR}-01-01`;
}

/** Même contrôle, qui lève l'erreur à afficher. */
export function assertEffectiveDate(value: MaybeDate, previous?: MaybeDate): void {
  if (effectiveDateInvalid(value, previous)) throw new Error(EFFECTIVE_DATE_INVALID);
}

/** Jour de paiement du loyer : du 1er au 28, un jour présent dans tous les mois (décision du 17/11/2026, m1). */
export const PAYMENT_DAY_MAX = 28;
export const PAYMENT_DAY_INVALID = "Le jour de paiement doit être compris entre 1 et 28.";

/**
 * Le jour de paiement saisi est-il hors de 1 à 28 ? Vide : non (son absence se contrôle à part).
 * Comme pour la date de prise d'effet, une valeur déjà enregistrée (`previous`) et inchangée passe toujours :
 * les dossiers existants au 29, 30 ou 31 ne sont pas bloqués.
 */
export function paymentDayInvalid(value: number | string | null | undefined, previous?: number | null): boolean {
  if (value === null || value === undefined || String(value).trim() === "") return false;
  const text = String(value).trim();
  const num = /^\d{1,2}$/.test(text) ? Number(text) : Number.NaN;
  if (previous != null && num === previous) return false;
  return !Number.isInteger(num) || num < 1 || num > PAYMENT_DAY_MAX;
}

/** Même contrôle, qui lève l'erreur à afficher. */
export function assertPaymentDay(value: number | string | null | undefined, previous?: number | null): void {
  if (paymentDayInvalid(value, previous)) throw new Error(PAYMENT_DAY_INVALID);
}

export const DATES_REQUIRED_WITH_TENANT = "Avec un locataire, indiquez la date de prise d'effet et le jour de paiement.";

/** Ce qu'il manque quand un locataire est connu (liste vide = rien ne manque). */
export function missingTenantDates(values: { effectiveDate?: MaybeDate; paymentDay?: number | string | null }): Array<"effectiveDate" | "paymentDay"> {
  const missing: Array<"effectiveDate" | "paymentDay"> = [];
  if (!day(values.effectiveDate)) missing.push("effectiveDate");
  const paymentDay = typeof values.paymentDay === "string" ? Number.parseInt(values.paymentDay, 10) : values.paymentDay;
  if (!paymentDay || !Number.isFinite(paymentDay) || paymentDay < 1 || paymentDay > 31) missing.push("paymentDay");
  return missing;
}
