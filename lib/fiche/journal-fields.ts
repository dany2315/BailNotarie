// Champs suivis par le journal des modifications du dossier, avec leur libellé et la façon d'afficher leur valeur.
// Sert à la fois à l'écriture (lib/prisma.ts : quels champs comparer) et à l'affichage (historique du dossier).

import { FAMILY_STATUS_LABELS, MATRIMONIAL_REGIME_LABELS } from "@/lib/utils/person-labels";
import { getBailTypeLabel } from "@/lib/utils/bails-labels";

type Format = "text" | "date" | "money" | "bool" | "json" | Record<string, string>;
interface FieldSpec {
  label: string;
  format?: Format;
}

const YES_NO_UNKNOWN = { YES: "Oui", NO: "Non", UNKNOWN: "Ne sait pas" };
const BAIL_TYPES = Object.fromEntries(
  ["BAIL_NU_3_ANS", "BAIL_NU_6_ANS", "BAIL_MEUBLE_1_ANS", "BAIL_MEUBLE_9_MOIS", "COMMERCIAL_3_6_9", "COMMERCIAL_DEROGATOIRE"].map((v) => [v, getBailTypeLabel(v)]),
);

const FURNITURE: Record<string, string> = {
  hasLiterie: "literie",
  hasRideaux: "volets ou rideaux",
  hasPlaquesCuisson: "plaques de cuisson",
  hasFour: "four",
  hasRefrigerateur: "réfrigérateur",
  hasCongelateur: "congélateur",
  hasVaisselle: "vaisselle",
  hasUstensilesCuisine: "ustensiles de cuisine",
  hasTable: "table",
  hasSieges: "sièges",
  hasEtageresRangement: "étagères de rangement",
  hasLuminaires: "luminaires",
  hasMaterielEntretien: "matériel d'entretien",
};

export const JOURNAL_FIELDS = {
  person: {
    civility: { label: "Civilité", format: { M: "Monsieur", MME: "Madame" } },
    firstName: { label: "Prénoms" },
    lastName: { label: "Nom" },
    birthName: { label: "Nom de naissance" },
    birthDate: { label: "Date de naissance", format: "date" },
    birthPlace: { label: "Lieu de naissance" },
    birthCountry: { label: "Pays de naissance" },
    nationality: { label: "Nationalité" },
    profession: { label: "Profession" },
    fullAddress: { label: "Adresse" },
    phone: { label: "Téléphone" },
    email: { label: "E-mail" },
    familyStatus: { label: "Situation familiale", format: FAMILY_STATUS_LABELS },
    matrimonialRegime: { label: "Régime matrimonial", format: MATRIMONIAL_REGIME_LABELS },
    fiscalResident: { label: "Résident fiscal en France", format: "bool" },
  },
  entreprise: {
    legalName: { label: "Dénomination" },
    name: { label: "Nom" },
    registration: { label: "Immatriculation" },
    siren: { label: "SIREN" },
    siret: { label: "SIRET" },
    legalFormLabel: { label: "Forme juridique" },
    nafCode: { label: "Code NAF" },
    capital: { label: "Capital" },
    rcsCity: { label: "Ville du RCS" },
    fullAddress: { label: "Siège" },
    phone: { label: "Téléphone" },
    email: { label: "E-mail" },
    representativeName: { label: "Représentant" },
    representativeRole: { label: "Qualité du représentant" },
    isRegistered: { label: "Société immatriculée", format: "bool" },
  },
  client: {
    type: { label: "Type de client", format: { PERSONNE_PHYSIQUE: "Personne physique", PERSONNE_MORALE: "Société" } },
    unionPlace: { label: "Lieu du mariage ou du PACS" },
    unionDate: { label: "Date du mariage ou du PACS", format: "date" },
    pacsRegime: { label: "Régime du PACS", format: { SEPARATION: "Séparation des patrimoines", INDIVISION: "Indivision" } },
    marriageContractDate: { label: "Date du contrat de mariage", format: "date" },
    marriageContractNotary: { label: "Notaire du contrat de mariage" },
    regimeModified: { label: "Régime matrimonial modifié", format: "bool" },
    partnerName: { label: "Conjoint" },
    divorceCourt: { label: "Tribunal du divorce" },
    divorceDate: { label: "Date du divorce", format: "date" },
  },
  property: {
    label: { label: "Nom du bien" },
    fullAddress: { label: "Adresse" },
    surfaceM2: { label: "Surface (m²)" },
    type: {
      label: "Type de bien",
      format: { APPARTEMENT: "Appartement", MAISON: "Maison", BOUTIQUE: "Boutique", BUREAU: "Bureau", LOCAL_ACTIVITE: "Local d'activité", ENTREPOT: "Entrepôt", AUTRE_LOCAL: "Autre local" },
    },
    legalStatus: { label: "Régime juridique", format: { PLEIN_PROPRIETE: "Monopropriété", CO_PROPRIETE: "Copropriété", LOTISSEMENT: "Lotissement" } },
    isTightZone: { label: "Zone tendue", format: "bool" },
    hasRentControl: { label: "Encadrement des loyers", format: "bool" },
    dpeClass: { label: "Classe énergie (DPE)" },
    gesClass: { label: "Classe climat (GES)" },
    dpeDate: { label: "Date du DPE", format: "date" },
    mainRooms: { label: "Pièces principales" },
    constructionPeriod: { label: "Époque de construction" },
    rentCapZone: { label: "Zone de l'encadrement" },
    syndicName: { label: "Syndic" },
    syndicEmail: { label: "E-mail du syndic" },
    syndicPhone: { label: "Téléphone du syndic" },
    subdivisionOver10Years: { label: "Lotissement autorisé il y a plus de 10 ans", format: YES_NO_UNKNOWN },
    designationUpToDate: { label: "Désignation du titre de propriété à jour", format: YES_NO_UNKNOWN },
    designationChanges: { label: "Désignation : ce qui a changé" },
    electricityOver15Years: { label: "Installation électrique de plus de 15 ans", format: "bool" },
    hasGasInstallation: { label: "Installation de gaz", format: "bool" },
    gasOver15Years: { label: "Installation de gaz de plus de 15 ans", format: "bool" },
    builtBefore1949: { label: "Construit avant 1949", format: "bool" },
    permitBefore1997: { label: "Permis de construire avant juillet 1997", format: "bool" },
    inShoppingCenter: { label: "Dans un ensemble immobilier", format: "bool" },
    complexType: { label: "Type d'ensemble", format: { SHOPPING_CENTER: "Centre commercial", ESTATE_COMPLEX: "Parc d'activités ou ASL" } },
    outbuildings: { label: "Dépendances" },
    ...Object.fromEntries(Object.entries(FURNITURE).map(([field, label]) => [field, { label: `Meublé : ${label}`, format: "bool" as const }])),
  },
  bail: {
    bailType: { label: "Type de bail", format: BAIL_TYPES },
    bailFamily: { label: "Famille de bail", format: { HABITATION: "Habitation", COMMERCIAL: "Commercial" } },
    rentAmount: { label: "Loyer hors charges", format: "money" },
    monthlyCharges: { label: "Charges", format: "money" },
    securityDeposit: { label: "Dépôt de garantie", format: "money" },
    effectiveDate: { label: "Date de prise d'effet", format: "date" },
    endDate: { label: "Date de fin", format: "date" },
    paymentDay: { label: "Jour de paiement" },
    notaryFeesShared: { label: "Frais de notaire partagés avec le locataire", format: "bool" },
    rentSupplementAmount: { label: "Complément de loyer", format: "money" },
    rentSupplementReason: { label: "Motif du complément de loyer" },
    relocationLetBefore: { label: "Logement déjà loué", format: "bool" },
    previousTenantLeftAt: { label: "Départ du locataire précédent", format: "date" },
    previousRentAmount: { label: "Loyer du locataire précédent", format: "money" },
    previousRentRevisedRecently: { label: "Loyer révisé dans les 12 derniers mois", format: "bool" },
    rentIncreaseReason: { label: "Motif de la hausse du loyer", format: { NONE: "Aucun", WORKS: "Travaux", UNDERVALUED: "Loyer sous-évalué" } },
    worksAmount: { label: "Montant des travaux", format: "money" },
    worksCompletedAt: { label: "Fin des travaux", format: "date" },
    neighborhoodRent: { label: "Loyer du voisinage", format: "money" },
    rentCapExemption: { label: "Exclusion de l'encadrement" },
    rentCapExemptionNote: { label: "Motif de l'exclusion" },
  },
  commercialTerms: {
    activity: { label: "Activité" },
    ancillaryActivities: { label: "Activités annexes" },
    previouslyLet: { label: "Local déjà loué", format: "bool" },
    previousActivity: { label: "Activité précédente" },
    currentlyVacant: { label: "Local vacant", format: "bool" },
    derogatoryMonths: { label: "Durée du bail dérogatoire (mois)" },
    keysHandoverDate: { label: "Remise des clés", format: "date" },
    rentFreeMonths: { label: "Franchise de loyer (mois)" },
    rentPeriodicity: { label: "Paiement du loyer", format: { MONTHLY: "Mensuel", QUARTERLY: "Trimestriel" } },
    vatApplicable: { label: "Loyer soumis à la TVA", format: "bool" },
    indexation: { label: "Révision du loyer", format: { ILC: "ILC", ILAT: "ILAT", NONE: "Aucune" } },
    entryFee: { label: "Pas-de-porte", format: "money" },
    feesPaidBy: { label: "Frais d'acte", format: { TENANT: "Locataire", OWNER: "Propriétaire", SHARED: "Partagés" } },
    chargesAllocation: { label: "Répartition des charges", format: "json" },
    hasPastWorks: { label: "Travaux réalisés", format: "bool" },
    pastWorks: { label: "Travaux réalisés (liste)", format: "json" },
    hasPlannedWorks: { label: "Travaux prévus", format: "bool" },
    plannedWorks: { label: "Travaux prévus (liste)", format: "json" },
    hasGuarantor: { label: "Garant", format: "bool" },
    guarantorName: { label: "Nom du garant" },
    guarantorEmail: { label: "E-mail du garant" },
    clauses: { label: "Clauses particulières", format: "json" },
    clausesNote: { label: "Précisions sur les clauses" },
    premisesBoughtDuringMarriage: { label: "Local acheté pendant le mariage", format: "bool" },
  },
  document: {
    kind: { label: "Type de pièce" },
    label: { label: "Nom de la pièce" },
    archivedAt: { label: "Retirée le", format: "date" },
  },
  diagnosticDecision: {
    revokedAt: { label: "Annulée le", format: "date" },
  },
} satisfies Record<string, Record<string, FieldSpec>>;

export type JournalEntity = keyof typeof JOURNAL_FIELDS;

export function trackedFields(entity: JournalEntity): string[] {
  return Object.keys(JOURNAL_FIELDS[entity]);
}

/** Valeur enregistrée dans le journal : texte, date au jour près quand elle est à minuit, JSON pour les listes. */
export function journalValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const iso = value.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso;
  }
  if (typeof value === "string") return value.trim() === "" ? null : value;
  if (Array.isArray(value)) return value.length === 0 ? null : JSON.stringify(value);
  if (typeof value === "object" && !("toFixed" in (value as object))) return JSON.stringify(value);
  return String(value);
}

const MONEY = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });
const DAY = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

/** Libellé d'un champ du journal (« person.firstName » → « Prénoms »). */
export function fieldLabel(field: string): string {
  const [entity, key] = field.split(".");
  return (JOURNAL_FIELDS as Record<string, Record<string, FieldSpec>>)[entity]?.[key]?.label ?? key ?? field;
}

/** Valeur d'un champ du journal, lisible (« true » → « Oui », « 2024-03-12 » → « 12 mars 2024 »). */
export function formatJournalValue(field: string, value: string | null): string | null {
  if (value === null) return null;
  const [entity, key] = field.split(".");
  const format = (JOURNAL_FIELDS as Record<string, Record<string, FieldSpec>>)[entity]?.[key]?.format ?? "text";
  if (typeof format === "object") return format[value] ?? value;
  switch (format) {
    case "bool":
      return value === "true" ? "Oui" : value === "false" ? "Non" : value;
    case "money": {
      const amount = Number(value);
      return Number.isFinite(amount) ? MONEY.format(amount) : value;
    }
    case "date": {
      const date = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
      return Number.isNaN(+date) ? value : DAY.format(date);
    }
    case "json":
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) return parsed.join(", ");
        if (Array.isArray(parsed)) return `${parsed.length} élément${parsed.length > 1 ? "s" : ""}`;
        return "Modifiée";
      } catch {
        return value;
      }
    default:
      return value;
  }
}

/** Diagnostics nommés dans les décisions de l'équipe (DiagnosticDecision.item). */
export const DIAGNOSTIC_ITEM_LABELS: Record<string, string> = {
  dpe: "DPE",
  erp: "État des risques",
  plomb: "Plomb",
  electricite: "Électricité",
  gaz: "Gaz",
  amiante: "Amiante",
  termites: "Termites",
  bruit: "Bruit",
  surface: "Surface",
  adresse: "Adresse des diagnostics",
};

export const DIAGNOSTIC_DECISION_LABELS: Record<string, string> = {
  CONFORME: "déclaré conforme",
  NON_CONCERNE: "non exigé pour ce bien",
  DATE: "date du nouveau diagnostic saisie",
};
