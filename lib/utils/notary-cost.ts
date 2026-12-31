/**
 * Prix du notaire pour un bail d'habitation, tel qu'il est annoncé partout (site, simulateur, formulaire
 * du propriétaire, message automatique du notaire). Une seule source : changer une valeur ici la change partout.
 *
 * Moitié du loyer hors charges + 300 € de frais de formalités et de vérification notariale (250 €, et 50 €
 * de procurations). Le prix est le même quel que soit le nombre de personnes, pour un bail sans garant.
 * Un bail commercial n'est pas concerné : ses honoraires sont libres.
 */
export const NOTARY_RENT_SHARE = 0.5;
export const NOTARY_FORMALITIES_FEE = 250;
export const NOTARY_PROCURATIONS_FEE = 50;
export const NOTARY_FIXED_FEES = NOTARY_FORMALITIES_FEE + NOTARY_PROCURATIONS_FEE;

/** Part du prix demandée d'avance par le notaire (provision sur frais). À ajuster ici si le notaire la change. */
export const NOTARY_PROVISION_SHARE = 0.5;

/** « 800 € », et les centimes seulement s'il y en a (« 752,50 € »). */
export const formatBailCurrency = (value: number) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);

/** Émoluments : la moitié du loyer hors charges. */
export const notaryRentPart = (rentAmount: number) => Math.max(0, rentAmount) * NOTARY_RENT_SHARE;

/** Prix total du bail notarié d'habitation, à partir du loyer mensuel hors charges. */
export const computeBailNotaryCost = (rentAmount: number) => notaryRentPart(rentAmount) + NOTARY_FIXED_FEES;

/** Provision sur frais, arrondie à l'euro supérieur ; partagée, chacun en paie exactement la moitié. */
export function computeNotaryProvision(rentAmount: number) {
  const total = Math.ceil(computeBailNotaryCost(rentAmount) * NOTARY_PROVISION_SHARE);
  return { total, each: total / 2 };
}

/** Ce que comprend le prix, en une phrase. */
export const BAIL_COST_FORMULA_HINT = `La moitié du loyer hors charges + ${NOTARY_FIXED_FEES} € de frais de formalités et de vérification notariale, procurations comprises. Même prix quel que soit le nombre de personnes, pour un bail sans garant.`;

/** Prix total partagé par moitié entre le propriétaire et le locataire. */
export function notaryFeesShares(rentAmount: number) {
  const total = computeBailNotaryCost(rentAmount);
  return { total, each: total / 2 };
}

export const FEES_SHARED_QUESTION = "Voulez-vous partager les frais de notaire avec votre locataire ?";
export const FEES_SHARED_ERROR = "Indiquez si vous partagez les frais de notaire";
export const FEES_SHARED_OPTIONS = [
  { value: "yes", label: "Oui, moitié-moitié" },
  { value: "no", label: "Non, je paie tout" },
] as const;

/** Frais de notaire en clair pour l'équipe et le notaire ; null si le propriétaire n'a pas encore répondu. */
export function notaryFeesText(shared: boolean | null | undefined, rentAmount: number): string | null {
  if (shared === null || shared === undefined) return null;
  if (!shared) return "À la charge du propriétaire";
  if (rentAmount <= 0) return "Partagés par moitié avec le locataire";
  const { total, each } = notaryFeesShares(rentAmount);
  return `Partagés par moitié avec le locataire : ${formatBailCurrency(each)} chacun (total ${formatBailCurrency(total)})`;
}
