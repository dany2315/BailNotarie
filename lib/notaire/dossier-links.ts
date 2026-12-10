/**
 * Adresses et filtres de la liste des dossiers du notaire. Module neutre (ni serveur ni client) : les pages
 * serveur (redirection des anciens liens, tableau de bord) et la liste côté navigateur s'en servent toutes les deux.
 */
import { DOSSIER_FILTER_TABS, DOSSIER_TAB_STATUSES, type DossierFilterTab } from "@/lib/utils/bails-labels";

export const dossierHref = (id: string) => `/notaire/dossiers/${id}`;

/**
 * Menu latéral replié ou déplié sur ordinateur, retenu d'une visite à l'autre. Ici et pas dans le menu (fichier
 * client) : le serveur le lit pour afficher le menu replié dès le premier rendu.
 */
export const NOTAIRE_SIDEBAR_COOKIE = "notaire-menu";

/** Filtre par statut retenu entre deux visites de la liste (le retour « Dossiers » y ramène). */
export const DOSSIERS_TAB_COOKIE = "notaire-dossiers-statut";

export const isDossierTab = (value: string | null | undefined): value is DossierFilterTab =>
  DOSSIER_FILTER_TABS.some((t) => t.value === value);

export const tabOf = (status: string): DossierFilterTab =>
  (Object.keys(DOSSIER_TAB_STATUSES) as DossierFilterTab[]).find((tab) => DOSSIER_TAB_STATUSES[tab].includes(status)) ??
  "en_cours";

/** Étapes du tableau de bord, ouvertes dans la liste : /notaire/dossiers?etape=<clé>. */
export const DOSSIER_STEPS = [
  { key: "preparation", label: "En préparation", statuses: ["DRAFT", "AWAITING_TENANT", "AWAITING_TENANT_FORM", "PENDING_VALIDATION"] },
  { key: "a_contacter", label: "À contacter", statuses: ["READY_FOR_NOTARY"] },
  { key: "contactes", label: "Clients contactés", statuses: ["CLIENT_CONTACTED"] },
  { key: "provision", label: "Provision reçue", statuses: ["PROVISION_RECEIVED"] },
  { key: "signes", label: "Signés", statuses: ["SIGNED"] },
] as const;

export type DossierStepKey = (typeof DOSSIER_STEPS)[number]["key"];

export const dossierStep = (key: string | null | undefined) => DOSSIER_STEPS.find((step) => step.key === key) ?? null;

export const dossiersStepHref = (key: DossierStepKey) => `/notaire/dossiers?etape=${key}`;
