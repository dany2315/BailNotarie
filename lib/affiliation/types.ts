/* Ce que l'Espace Pro et l'équipe affichent. Sans dépendance serveur. Montants en euros (en centimes en base). */

export type Step = "invite" | "inscrit" | "dossier" | "signe" | "sans_suite";
export type MoneyStatus = "a_venir" | "disponible" | "a_verifier" | "demande" | "verse" | "annule";
export type Via = "whatsapp" | "email" | "qr" | "affichette" | "lien" | "equipe";

export type Lease = { id: string; kind: "habitation" | "commercial"; amount: number; money: MoneyStatus; date: string };
export type Owner = {
  id: string;
  name: string;
  email: string;
  step: Step;
  since: string;
  leases: Lease[];
  /** Pourquoi c'est le bon moment pour lui écrire. */
  nudge?: string;
  /** Le propriétaire a tout rempli : inutile de le relancer. */
  complete?: boolean;
  via?: Via;
  /** Première ouverture de son lien personnel. */
  opened?: string;
  /** Lien personnel, sans « www ». */
  link: string;
  /** Fiche du propriétaire : rempli pour l'équipe seulement. */
  clientId?: string;
};
export type Withdrawal = { id: string; amount: number; status: "demande" | "verse" | "refuse"; reason?: string; date: string; account: string; /** Pour l'équipe seulement */ invoiceName?: string };
export type Rates = { habitation: number; palier: number; commercial: number };

export type Pro = {
  id: string;
  company: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  siret: string;
  address: string;
  job: string;
  /** Affiché : « bailnotarie.fr/r/agence-dupont » */
  link: string;
  /** Copié : adresse complète */
  url: string;
  opens: number;
  opensBy: { whatsapp: number; email: number; qr: number; affichette: number };
  mails: { activity: boolean; stalled: boolean; monthly: boolean };
};

export type ProData = {
  pro: Pro;
  owners: Owner[];
  leases: Array<Lease & { owner: string }>;
  balance: number;
  coming: number;
  requested: number;
  paid: number;
  signedCount: number;
  signedHousing: number;
  rates: Rates;
  suspended: boolean;
  companyPending: boolean;
  beneficiary: boolean;
  /** 4 derniers chiffres du compte enregistré */
  account: string;
  withdrawals: Withdrawal[];
  /** Aucun propriétaire pour l'instant */
  fresh: boolean;
  month: { label: string; count: number; total: number };
  celebration: { name: string; amount: number } | null;
};

export const STEP_LABELS: Record<Step, string> = {
  invite: "Invitation envoyée",
  inscrit: "Inscrit",
  dossier: "Dossier en cours",
  signe: "Signé",
  sans_suite: "Sans suite",
};
export const STEP_ORDER: Step[] = ["invite", "inscrit", "dossier", "signe"];
export const MONEY_LABELS: Record<MoneyStatus, string> = {
  a_venir: "À venir",
  disponible: "Disponible",
  a_verifier: "En vérification",
  demande: "Retrait demandé",
  verse: "Versé",
  annule: "Annulé",
};

export const JOBS = ["Agence immobilière", "Gestionnaire", "Mandataire", "Diagnostiqueur", "Chasseur / clé en main", "Courtier en prêt", "Courtier en assurance", "Marchand de biens"];
export const MIN_WITHDRAWAL = 30;
/** Pourquoi un retrait n'est pas possible maintenant, dit au professionnel ; null s'il peut le demander. */
export function withdrawalBlock(d: Pick<ProData, "balance" | "requested" | "suspended" | "companyPending">): string | null {
  if (d.suspended) return "Compte suspendu, retraits bloqués";
  if (d.companyPending) return "Retraits ouverts dès que votre société est vérifiée";
  if (d.requested > 0) return "Un retrait est en cours. Le prochain s'ouvre dès qu'il est versé";
  if (d.balance >= MIN_WITHDRAWAL) return null;
  if (d.balance <= 0) return `Retrait possible dès ${MIN_WITHDRAWAL} €`;
  return `Encore ${(MIN_WITHDRAWAL - d.balance).toLocaleString("fr-FR")} € pour demander un retrait`;
}
/** À partir de ce nombre de baux d'habitation déjà signés, le tarif du palier s'applique. */
export const TIER_AFTER = 10;
export const TERMS_VERSION = "2026-12-28";
/** Factures et RIB d'une même demande : limite d'envoi de l'hébergeur. */
export const MAX_FILES_BYTES = 4 * 1024 * 1024;

export const shareMessage = (link: string) => `Bonjour, pour louer votre bien avec un bail notarié, vous pouvez ouvrir votre dossier ici : ${link}`;
export const reminderMessage = (owner: Pick<Owner, "name" | "step" | "link">) =>
  owner.step === "invite"
    ? `Bonjour ${owner.name}, avez-vous pu regarder pour votre bail notarié ? Votre dossier s'ouvre ici : ${owner.link}`
    : `Bonjour ${owner.name}, votre dossier de bail notarié est commencé. Vous pouvez le finir ici : ${owner.link}`;

/* ---------- Côté équipe ---------- */

export type AdminPro = {
  id: string;
  company: string;
  contact: string;
  email: string;
  job: string;
  owners: number;
  signed: number;
  due: number;
  paid: number;
  status: "actif" | "verifier" | "suspendu" | "refuse";
  since: string;
};
export type AdminCheck = {
  id: string;
  type: "commission" | "inscription";
  kind: string;
  title: string;
  reason: string;
  left: [label: string, name: string, detail: string];
  right: [label: string, name: string, detail: string];
  yes: string;
  no: string;
};
export type AdminWithdrawal = {
  id: string;
  proId: string;
  company: string;
  amount: number;
  date: string;
  invoiceName: string;
  /** Vide une fois le bénéficiaire enregistré */
  ribName: string;
  iban: string;
  beneficiary: boolean;
  account: string;
  /** Un bail de ce retrait n'est plus signé : à refuser */
  problem: string;
};
export type AffiliateTag = { id: string; name: string };

/* ---------- IBAN ---------- */

export const cleanIban = (value: string) => value.replace(/[^0-9a-z]/gi, "").toUpperCase();
export const formatIban = (value: string) => cleanIban(value).replace(/(.{4})(?=.)/g, "$1 ");
const IBAN_LENGTHS: Record<string, number> = { FR: 27, MC: 27, BE: 16, DE: 22, ES: 24, IT: 27, LU: 20, NL: 18, PT: 25, IE: 22, LT: 20, CH: 21, GB: 22, AT: 20 };
/** Longueur du pays et clé de contrôle (reste 1 modulo 97). */
export function isValidIban(value: string) {
  const iban = cleanIban(value);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const length = IBAN_LENGTHS[iban.slice(0, 2)];
  if (length && iban.length !== length) return false;
  let rest = 0;
  for (const char of iban.slice(4) + iban.slice(0, 4)) {
    const digits = /[A-Z]/.test(char) ? String(char.charCodeAt(0) - 55) : char;
    for (const d of digits) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1;
}
