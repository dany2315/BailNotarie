/**
 * Catalogue des notifications de l'équipe : le seul endroit qui sait écrire une notification.
 *
 * La cloche, le toast, l'alerte du téléphone et le récap du matin affichent tous ce texte. Règles :
 * - jamais de code technique (READY_FOR_NOTARY…) ni de mot anglais (lead, intake, landing page) ;
 * - toujours qui, quoi, quel logement, et pour ce qui demande une action, quoi faire ensuite ;
 * - un titre court (il doit tenir sur un écran verrouillé), le détail dans la phrase ;
 * - le dossier est cité dans la phrase, par son propriétaire puis l'adresse : « la rédaction du bail de Marie Dubois
 *   (12 rue des Lilas) commence », jamais collé en fin de phrase après un « · » (demande du 08/12/2026).
 *
 * Aucun import serveur : ce fichier est aussi chargé par les composants du navigateur. Les anciennes
 * notifications, sans nom ni adresse dans leurs données, ont toujours une phrase de repli lisible.
 */
import { STATUS_LABELS, type BailStatusValue } from "@/lib/utils/bail-stage";

export type NotificationLevel = "URGENT" | "TODO" | "GOOD" | "INFO";
export type NotificationFamily = "money" | "clients" | "notaire" | "site" | "colleagues";
export type NotificationIcon =
  | "money"
  | "money-alert"
  | "form"
  | "form-alert"
  | "reply"
  | "folder"
  | "folder-check"
  | "clock"
  | "notary"
  | "signed"
  | "stop"
  | "phone"
  | "user"
  | "comment"
  | "trash"
  | "chat"
  | "documents";

export const LEVEL_LABELS: Record<NotificationLevel, string> = {
  URGENT: "Urgent",
  TODO: "À faire",
  GOOD: "Bonne nouvelle",
  INFO: "Pour info",
};

export const FAMILY_LABELS: Record<NotificationFamily, { label: string; hint: string }> = {
  money: { label: "Argent", hint: "Frais de dossier payés, paiements refusés" },
  clients: { label: "Clients et dossiers", hint: "Formulaires reçus, réponses des clients, dossiers à vérifier ou bloqués" },
  notaire: { label: "Notaire", hint: "Étapes du notaire, signature, demandes de documents, notaire qui n'avance pas" },
  site: { label: "Site internet", hint: "Demandes de rappel et commentaires du blog" },
  colleagues: { label: "Collègues", hint: "Notes où un collègue vous mentionne avec @" },
};

/**
 * Les notifications qu'on peut faire sonner ou non, une par une (page « Réglages des alertes »), rangées par famille.
 * `on` : réglage par défaut. Ce que trouve la recherche du matin (formulaire jamais ouvert, relance sans réponse…)
 * n'y figure pas : jamais d'alerte une par une, c'est le récap de 9 h qui le résume.
 */
export interface AlertKind {
  key: string;
  family: Exclude<NotificationFamily, "colleagues">;
  label: string;
  on: boolean;
  urgent?: boolean;
}

export const ALERT_KINDS: AlertKind[] = [
  { key: "payment-received", family: "money", label: "Frais de dossier payés", on: true },
  { key: "payment-failed", family: "money", label: "Paiement refusé", on: true, urgent: true },

  { key: "signup", family: "clients", label: "Inscription sur le site", on: true },
  { key: "intake-submitted", family: "clients", label: "Formulaire reçu", on: true },
  { key: "email-bounced", family: "clients", label: "Adresse e-mail rejetée", on: true },
  { key: "affiliation", family: "clients", label: "Professionnel : retrait demandé ou compte à vérifier", on: true },
  { key: "prospect-replied", family: "clients", label: "Prospection : un professionnel a répondu", on: true },
  { key: "prospect-call", family: "clients", label: "Prospection : appel reçu ou manqué", on: true },
  { key: "prospect-meeting", family: "clients", label: "Prospection : rendez-vous dans 10 minutes", on: true },
  { key: "dossier-complete", family: "clients", label: "Dossier complet : à vérifier", on: true, urgent: true },
  { key: "complement-submitted", family: "clients", label: "Réponse du client à contrôler", on: true },
  { key: "tenant-removal", family: "clients", label: "Le propriétaire demande à retirer son locataire", on: true },
  { key: "diagnostics", family: "clients", label: "Diagnostics à contrôler", on: true },

  { key: "notary-back", family: "notaire", label: "Le notaire est revenu en arrière", on: true },
  { key: "provision-message", family: "notaire", label: "Message de provision envoyé aux clients", on: true },
  { key: "provision", family: "notaire", label: "Provision versée au notaire", on: true },
  { key: "signed", family: "notaire", label: "Bail signé", on: true },
  { key: "client-abandons", family: "notaire", label: "Le client abandonne", on: true, urgent: true },
  { key: "notary-stopped", family: "notaire", label: "Dossier arrêté par le notaire", on: true, urgent: true },
  { key: "notary-contacted", family: "notaire", label: "Le notaire a contacté les clients", on: false },
  { key: "notary-progress", family: "notaire", label: "Le notaire a avancé le dossier", on: false },
  { key: "notary-requests", family: "notaire", label: "Le notaire demande des documents", on: false },
  { key: "notary-reply", family: "notaire", label: "Le client a répondu au notaire", on: false },

  { key: "contact-request", family: "site", label: "Demande de rappel", on: true },
  { key: "blog-comment", family: "site", label: "Commentaire sur le blog", on: true },
];

/**
 * Contenu du récap de 9 h : seulement ce qui attend sans bouger, trouvé par la recherche du matin. Ce qui arrive dans
 * la journée (paiement refusé, formulaire reçu…) est signalé sur le moment, pas dans le récap (choix du 06/12/2026).
 */
export const DIGEST_CONTENTS: { label: string; after: string }[] = [
  { label: "Propriétaire arrivé au paiement sans payer", after: "après 1 jour" },
  { label: "Formulaire jamais ouvert", after: "après 2 jours" },
  { label: "Formulaire commencé mais pas envoyé", after: "après 1 jour" },
  { label: "Client qui n'a pas répondu à une demande", after: "après 1 jour" },
  { label: "Dossier qui n'avance plus", after: "après 7 jours" },
  { label: "Notaire qui n'a pas contacté les clients", after: "après 7 jours" },
  { label: "Client qui attend une réponse du notaire", after: "après 48 h" },
];

const SIMPLE_KINDS: Record<string, string> = {
  PAYMENT_RECEIVED: "payment-received",
  PAYMENT_FAILED: "payment-failed",
  CLIENT_CREATED_FROM_LANDING_PAGE: "signup",
  INTAKE_SUBMITTED: "intake-submitted",
  EMAIL_BOUNCED: "email-bounced",
  AFFILIATE_WITHDRAWAL_REQUESTED: "affiliation",
  AFFILIATE_TO_REVIEW: "affiliation",
  PROSPECT_REPLIED: "prospect-replied",
  PROSPECT_CALL_MISSED: "prospect-call",
  PROSPECT_CALL_DUE: "prospect-meeting",
  DIAGNOSTICS_TO_REVIEW: "diagnostics",
  COMPLEMENT_REQUESTED_BY_NOTAIRE: "notary-requests",
  CONTACT_REQUEST: "contact-request",
  BLOG_COMMENT: "blog-comment",
  TENANT_REMOVAL_REQUESTED: "tenant-removal",
  PROVISION_MESSAGE_SENT: "provision-message",
};

const NOTARY_STEP_KINDS: Record<string, string> = {
  CLIENT_CONTACTED: "notary-contacted",
  PROVISION_RECEIVED: "provision",
  SIGNED: "signed",
  DESISTE: "client-abandons",
  CLASSE_SANS_SUITE: "notary-stopped",
};

/** Ligne des réglages dont dépend cette notification (null : pas réglable une par une, ex. mention d'un collègue). */
export function notificationKind(input: NotificationInput): string | null {
  const meta = (input.metadata ?? {}) as Meta;
  if (SIMPLE_KINDS[input.type]) return SIMPLE_KINDS[input.type];
  switch (input.type) {
    case "CLIENT_CREATED":
      return meta.createdByForm && !meta.fromLeadConversion ? "signup" : null;
    case "COMPLEMENT_SUBMITTED":
      return meta.byNotary ? "notary-reply" : "complement-submitted";
    case "BAIL_STATUS_CHANGED": {
      const to = String(meta.newStatus ?? "");
      if (!meta.byNotaire) return to === "PENDING_VALIDATION" ? "dossier-complete" : null;
      const from = String(meta.oldStatus ?? "");
      if (NOTARY_ORDER.includes(to) && NOTARY_ORDER.indexOf(to) < NOTARY_ORDER.indexOf(from)) return "notary-back";
      return NOTARY_STEP_KINDS[to] ?? "notary-progress";
    }
    default:
      return null;
  }
}

/** Ce qu'il faut pour décrire une notification (une ligne de la table Notification, ou ce qu'on s'apprête à créer). */
export interface NotificationInput {
  type: string;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: unknown;
  createdBy?: { name?: string | null; email?: string | null } | null;
}

export interface NotificationView {
  title: string;
  body: string;
  level: NotificationLevel;
  family: NotificationFamily;
  icon: NotificationIcon;
  /** Page à ouvrir au clic (chemin de l'application, ou lien tel:/mailto:). Null : rien à ouvrir. */
  href: string | null;
  /** Libellé du bouton. */
  actionLabel: string | null;
  /** Ne s'affiche plus dans la cloche (types arrêtés, trop de bruit) : une nouvelle n'est jamais créée. */
  hidden: boolean;
  /** « Pour info » qui alerte quand même les appareils (inscription sur le site, commentaire du blog, mention). */
  alert?: boolean;
}

/** Types qui ne sont plus créés : les anciennes lignes restent en base mais ne s'affichent plus. */
export const HIDDEN_TYPES = new Set([
  "PROPERTY_CREATED",
  "PROPERTY_UPDATED",
  "CLIENT_UPDATED",
  "BAIL_UPDATED",
  "INTAKE_REVOKED",
  "COMPLETION_STATUS_CHANGED",
  // Arrêtées après la revue du 06/12/2026 : ce que fait un collègue se voit déjà dans les fiches et l'historique.
  "LEAD_CREATED",
  "LEAD_CONVERTED",
  "BAIL_CREATED",
  "BAIL_DELETED",
  "CLIENT_DELETED",
  "PROPERTY_DELETED",
]);

type Meta = Record<string, any>;

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text && text !== "À compléter" ? text : null;
}

/** Adresse courte pour une ligne : « 12 rue des Lilas, 75011 Paris », coupée si très longue. */
function place(meta: Meta): string | null {
  const text = clean(meta.propertyLabel) ?? clean(meta.bailPropertyLabel) ?? clean(meta.propertyAddress) ?? clean(meta.address);
  if (!text) return null;
  return text.length > 70 ? `${text.slice(0, 69)}…` : text;
}

function actor(meta: Meta, input: NotificationInput): string {
  return clean(meta.actorName) ?? clean(input.createdBy?.name) ?? clean(input.createdBy?.email?.split("@")[0]) ?? "Un collègue";
}

function notaryName(meta: Meta): string {
  const name = clean(meta.notaireName);
  if (!name) return "Le notaire";
  return /^ma[iî]tre\b|^me\b/i.test(name) ? name : `Maître ${name}`;
}

function roleWord(meta: Meta): "propriétaire" | "locataire" | null {
  const raw = String(meta.role ?? meta.intakeTarget ?? meta.profileType ?? meta.target ?? "").toUpperCase();
  if (raw.includes("OWNER") || raw.includes("PROPRI")) return "propriétaire";
  if (raw.includes("TENANT") || raw.includes("LOCATAIRE")) return "locataire";
  return null;
}

/** « Marie Dubois » ou, sans nom, « le locataire » / « le client ». */
function who(meta: Meta, fallback = "le client"): string {
  const name = clean(meta.clientName) ?? clean(meta.name);
  if (name) return name;
  const role = roleWord(meta);
  return role ? `le ${role}` : fallback;
}

function capitalize(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

function join(...parts: Array<string | null | undefined | false>): string {
  return parts.filter(Boolean).join(" · ");
}

/** Phrases mises bout à bout : « Formulaire reçu. Diagnostics : 2 à vérifier ». */
function sentences(...parts: Array<string | null | undefined | false>): string {
  return parts
    .filter((part): part is string => Boolean(part))
    .map((part, index, all) => (index < all.length - 1 && !/[.!?»]$/.test(part) ? `${part}.` : part))
    .join(" ");
}

/** « de Marie Dubois », « d'Alain Martin », « du locataire ». */
function of(name: string): string {
  // « le locataire » (minuscule, écrit par `who`), pas un nom de famille comme « Le Goff ».
  if (/^le /.test(name)) return `du ${name.slice(3)}`;
  return /^[aeiouyàâäéèêëîïôöùûü]/i.test(name) ? `d'${name}` : `de ${name}`;
}

type Prep = "" | "de" | "à" | "pour" | "dans";
const ARTICLE: Record<Prep, string> = { "": "le", de: "du", à: "au", pour: "pour le", dans: "dans le" };
const POSSESSIVE: Record<Prep, string> = { "": "son", de: "de son", à: "à son", pour: "pour son", dans: "dans son" };

/** Le client dont parle la notification est-il le propriétaire du dossier ? Alors on écrit « son bail ». */
function isOwner(meta: Meta): boolean {
  if (roleWord(meta) === "propriétaire") return true;
  const name = clean(meta.clientName);
  const owner = clean(meta.ownerName);
  return Boolean(name && owner && name.toLowerCase() === owner.toLowerCase());
}

/**
 * Le dossier désigné par son propriétaire, puis l'adresse : « du bail de Marie Dubois (12 rue des Lilas) ».
 * `self` : c'est le propriétaire qui agit, d'où « son bail (12 rue des Lilas) ». Sans nom ni adresse : null.
 */
function dossierRef(meta: Meta, noun: "bail" | "dossier", prep: Prep = "", self = false): string | null {
  const owner = clean(meta.ownerName);
  const address = place(meta);
  if (self) return `${POSSESSIVE[prep]} ${noun}${address ? ` (${address})` : ""}`;
  if (owner) return `${ARTICLE[prep]} ${noun} ${of(owner)}${address ? ` (${address})` : ""}`;
  if (address) return `${ARTICLE[prep]} ${noun} du ${address}`;
  return null;
}

/** Ajoute un morceau de phrase précédé d'une espace, ou rien. */
function sp(text: string | null | undefined): string {
  return text ? ` ${text}` : "";
}

/** « Paul Martin (locataire) », « Marie Dubois », ou « le locataire » sans nom. */
function whoRole(meta: Meta, fallback = "le client"): string {
  const name = clean(meta.clientName) ?? clean(meta.name);
  return name && roleWord(meta) === "locataire" ? `${name} (locataire)` : who(meta, fallback);
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count > 1 ? many : one}`;
}

function days(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** Lien de la page concernée, d'après la cible de la notification et ses données. */
export function targetHref(input: NotificationInput): string | null {
  const meta = (input.metadata ?? {}) as Meta;
  const id = input.targetId;
  // Notification d'un notaire : toujours vers son espace.
  if (input.targetType === "NOTAIRE_DOSSIER") return id ? `/notaire/dossiers/${id}` : "/notaire/dossiers";
  if (meta.bailId && typeof meta.bailId === "string") return `/interface/baux/${meta.bailId}`;
  switch (input.targetType) {
    case "BAIL":
      return id ? `/interface/baux/${id}` : null;
    case "CLIENT":
      return id ? `/interface/clients/${id}` : null;
    case "PROPERTY":
      return id ? `/interface/properties/${id}` : null;
    case "NOTAIRE_DOSSIER":
      return id ? `/notaire/dossiers/${id}` : null;
    case "INTAKE":
      if (meta.clientId && typeof meta.clientId === "string") return `/interface/clients/${meta.clientId}`;
      return "/interface/intakes";
    default:
      return null;
  }
}

function statusLabel(status: unknown): string {
  return STATUS_LABELS[status as BailStatusValue] ?? "une nouvelle étape";
}

const NOTARY_ORDER = ["READY_FOR_NOTARY", "CLIENT_CONTACTED", "PROVISION_RECEIVED", "SIGNED"];

function describeStatusChange(meta: Meta, input: NotificationInput, href: string | null): Omit<NotificationView, "hidden"> & { hidden?: boolean } {
  const to = String(meta.newStatus ?? "");
  const from = String(meta.oldStatus ?? "");
  const base = { href, family: "notaire" as NotificationFamily };
  const dossier = dossierRef(meta, "dossier") ?? "le dossier";
  const bail = dossierRef(meta, "bail") ?? "le bail";

  if (meta.byNotaire) {
    const notary = notaryName(meta);
    const back = NOTARY_ORDER.includes(to) && NOTARY_ORDER.indexOf(to) < NOTARY_ORDER.indexOf(from);
    if (back) {
      return {
        ...base,
        title: "Le notaire est revenu en arrière",
        body: `${notary} a remis ${dossier} à l'étape « ${statusLabel(to)} »`,
        level: "TODO",
        icon: "notary",
        actionLabel: "Voir le dossier",
      };
    }
    switch (to) {
      case "CLIENT_CONTACTED":
        return {
          ...base,
          title: "Le notaire a contacté les clients",
          body: `${notary} a contacté les clients${sp(dossierRef(meta, "bail", "de"))}`,
          level: "INFO",
          icon: "notary",
          actionLabel: "Voir le dossier",
        };
      case "PROVISION_RECEIVED":
        return {
          ...base,
          title: "Provision versée au notaire",
          body: `Le client a payé ${notary} : la rédaction ${dossierRef(meta, "bail", "de") ?? "du bail"} commence`,
          level: "GOOD",
          icon: "money",
          actionLabel: "Voir le dossier",
        };
      case "SIGNED":
        return { ...base, title: "Bail signé", body: `${notary} a fait signer ${bail}`, level: "GOOD", icon: "signed", actionLabel: "Voir le dossier" };
      case "DESISTE":
        return {
          ...base,
          title: "Le client abandonne",
          body: `${notary} indique que le client renonce ${dossierRef(meta, "bail", "à") ?? "au bail"}`,
          level: "URGENT",
          icon: "stop",
          actionLabel: "Voir le dossier",
        };
      case "CLASSE_SANS_SUITE":
        return {
          ...base,
          title: "Dossier arrêté par le notaire",
          body: `${notary} a classé sans suite ${dossier}`,
          level: "URGENT",
          icon: "stop",
          actionLabel: "Voir le dossier",
        };
      default:
        return {
          ...base,
          title: "Le notaire a avancé le dossier",
          body: `${notary} a fait passer ${dossier} à l'étape « ${statusLabel(to)} »`,
          level: "INFO",
          icon: "notary",
          actionLabel: "Voir le dossier",
        };
    }
  }

  switch (to) {
    case "PENDING_VALIDATION":
      return {
        ...base,
        family: "clients",
        title: "Dossier complet : à vérifier",
        body: sentences(
          `Propriétaire et locataire ont tout envoyé${sp(dossierRef(meta, "bail", "pour"))}. Il reste à vérifier les pièces avant de l'envoyer au notaire.`,
          clean(meta.diagnostics) && `Diagnostics : ${clean(meta.diagnostics)}`,
        ),
        level: "URGENT",
        icon: "folder-check",
        actionLabel: "Vérifier le dossier",
      };
    case "READY_FOR_NOTARY":
      // Plus créée : la personne qui valide le dossier choisit elle-même le notaire.
      return {
        ...base,
        hidden: true,
        family: "clients",
        title: "Prêt à partir chez le notaire",
        body: `${capitalize(dossier)} est validé. Prochaine étape : le confier à un notaire.`,
        level: "TODO",
        icon: "notary",
        actionLabel: "Choisir le notaire",
      };
    default:
      // Plus créée : ces changements sont faits par l'équipe elle-même et restent dans l'historique du dossier.
      return {
        ...base,
        hidden: true,
        family: "clients",
        title: "Le dossier change d'étape",
        body: `${capitalize(dossier)} passe à l'étape « ${statusLabel(to)} »`,
        level: "INFO",
        icon: "folder",
        actionLabel: "Voir le dossier",
      };
  }
}

/** Décrit une notification : titre, phrase, niveau, famille, lien et bouton. */
export function describeNotification(input: NotificationInput): NotificationView {
  const meta = (input.metadata ?? {}) as Meta;
  const href = targetHref(input);
  const where = place(meta);
  const hidden = HIDDEN_TYPES.has(input.type);
  const view = (v: Omit<NotificationView, "hidden"> & { hidden?: boolean }): NotificationView => ({ ...v, hidden: hidden || Boolean(v.hidden) });

  switch (input.type) {
    // ——— Argent ———
    case "PAYMENT_RECEIVED":
      return view({
        title: "Frais de dossier payés",
        body: `${capitalize(who(meta))} a payé${meta.amountLabel ? ` ${meta.amountLabel}` : ""}${sp(dossierRef(meta, "bail", "pour", isOwner(meta)))}`,
        level: "GOOD",
        family: "money",
        icon: "money",
        href,
        actionLabel: "Voir le dossier",
      });
    case "PAYMENT_FAILED":
      return view({
        title: "Paiement refusé",
        body: `Le paiement de ${who(meta)}${sp(dossierRef(meta, "bail", "pour", isOwner(meta)))} a été refusé${clean(meta.reason) ? ` (${clean(meta.reason)})` : ""}. Il faut le recontacter`,
        level: "URGENT",
        family: "money",
        icon: "money-alert",
        href,
        actionLabel: href ? "Voir le dossier" : null,
      });
    case "PAYMENT_OVERDUE":
      return view({
        title: meta.atPaymentStep ? "Arrêté au paiement des frais" : "Frais toujours pas payés",
        // Seulement un propriétaire arrivé à l'étape du paiement de son formulaire, sans payer (anciennes : dossier ouvert).
        body: meta.atPaymentStep
          ? `${capitalize(clean(meta.ownerName) ?? "le propriétaire")} a atteint le paiement des frais ${dossierRef(meta, "bail", "de", true)} il y a ${plural(days(meta.days) ?? 1, "jour", "jours")}, sans payer`
          : `${capitalize(dossierRef(meta, "dossier") ?? "le dossier")} a été ouvert il y a ${plural(days(meta.days) ?? 7, "jour", "jours")}, toujours sans paiement`,
        level: "TODO",
        family: "money",
        icon: "money-alert",
        href,
        actionLabel: "Relancer",
      });

    // ——— Clients et formulaires ———
    case "CLIENT_CREATED_FROM_LANDING_PAGE":
      return view({
        title: roleWord(meta) === "locataire" ? "Nouveau locataire inscrit sur le site" : "Nouveau propriétaire inscrit sur le site",
        body: `${capitalize(who(meta, "Une personne"))} vient de commencer un dossier sur bailnotarie.fr. Il reste à remplir le formulaire.`,
        level: "INFO",
        family: "clients",
        icon: "user",
        href,
        actionLabel: "Voir sa fiche",
        alert: true,
      });
    case "INTAKE_SUBMITTED": {
      const role = roleWord(meta);
      return view({
        title: role === "locataire" ? "Formulaire du locataire reçu" : role === "propriétaire" ? "Formulaire du propriétaire reçu" : "Formulaire reçu",
        body: sentences(
          `${capitalize(whoRole(meta))} a envoyé ses informations et ses pièces${sp(dossierRef(meta, "bail", "pour", isOwner(meta)))}`,
          clean(meta.diagnostics) && `Diagnostics : ${clean(meta.diagnostics)}`,
          clean(meta.birthCertificates) && `Acte de naissance : ${clean(meta.birthCertificates)}`,
        ),
        level: "TODO",
        family: "clients",
        icon: "form",
        href,
        actionLabel: "Voir ce qui a été envoyé",
      });
    }
    case "INTAKE_NOT_OPENED": {
      const sent = plural(days(meta.days) ?? 2, "jour", "jours");
      const address = clean(meta.email) ? ` (${clean(meta.email)})` : "";
      // Retour de Resend : l'e-mail est bien arrivé, c'est le client qui ne réagit pas ; sinon on ne sait pas.
      const delivered = meta.emailStatus === "DELIVERED" || meta.emailStatus === "COMPLAINED";
      const person = capitalize(whoRole(meta));
      const link = `le lien${sp(dossierRef(meta, "bail", "de", isOwner(meta)))}`;
      return view({
        title: "Formulaire jamais ouvert",
        body: delivered
          ? `${person} a bien reçu ${link} il y a ${sent}${address}, sans l'ouvrir. Il est peut-être dans ses indésirables`
          : meta.emailStatus === "SOFT_BOUNCED"
            ? `${person} n'a pas reçu ${link}, envoyé il y a ${sent} : sa messagerie l'a refusé pour le moment (boîte pleine ou indisponible)${address}`
            : `${person} n'a pas ouvert ${link}, envoyé il y a ${sent}. L'adresse e-mail est peut-être fausse${address}`,
        level: "TODO",
        family: "clients",
        icon: "form-alert",
        href,
        actionLabel: delivered ? "Appeler ou relancer" : "Vérifier l'adresse e-mail",
      });
    }
    case "EMAIL_BOUNCED":
      return view({
        title: roleWord(meta) === "locataire" ? "Adresse du locataire rejetée" : roleWord(meta) === "propriétaire" ? "Adresse du propriétaire rejetée" : "Adresse e-mail rejetée",
        body: (() => {
          const name = clean(meta.clientName) ?? clean(meta.name);
          const details = [name && roleWord(meta) === "locataire" ? "locataire" : null, clean(meta.email)].filter(Boolean).join(", ");
          return `L'e-mail envoyé à ${who(meta)}${details ? ` (${details})` : ""}${sp(dossierRef(meta, "bail", "pour", isOwner(meta)))} n'a pas pu être remis : ${clean(meta.reason) ?? "l'adresse n'existe pas"}. Corrigez l'adresse sur sa fiche, puis renvoyez le lien`;
        })(),
        level: "TODO",
        family: "clients",
        icon: "form-alert",
        href,
        actionLabel: "Corriger l'adresse",
      });
    case "AFFILIATE_WITHDRAWAL_REQUESTED":
      return view({
        title: "Retrait demandé par un professionnel",
        body: `${clean(meta.company) ?? "Un professionnel"} demande ${clean(meta.amount) ?? "un retrait"}. Vérifiez sa facture, puis faites le virement`,
        level: "TODO",
        family: "clients",
        icon: "form-alert",
        href: "/interface/affiliation?onglet=retraits",
        actionLabel: "Traiter le retrait",
      });
    case "AFFILIATE_TO_REVIEW":
      return view({
        title: meta.commission ? "Commission à vérifier" : "Inscription Espace Pro à vérifier",
        body: `${clean(meta.company) ?? "Un professionnel"} : ${clean(meta.reason) ?? "à regarder avant de payer"}`,
        level: "TODO",
        family: "clients",
        icon: "form-alert",
        href: "/interface/affiliation?onglet=verifier",
        actionLabel: "Vérifier",
      });
    case "PROSPECT_REPLIED":
      return view({
        title: `${clean(meta.name) ?? "Un professionnel"} vous a répondu`,
        body: clean(meta.excerpt) ?? "Ouvrez la conversation pour lire son message",
        level: "TODO",
        family: "clients",
        icon: "form-alert",
        href: `/interface/affiliation/prospection/messagerie${input.targetId ? `?avec=${encodeURIComponent(input.targetId)}` : ""}`,
        actionLabel: "Lire et répondre",
      });
    case "PROSPECT_CALL_DUE":
      return view({
        title: `Rendez-vous à ${(clean(meta.heure) ?? "").replace(":", " h ").replace(/ 00$/, "")} : ${clean(meta.name) ?? "un prospect"}`,
        body: [meta.company !== meta.name ? clean(meta.company) : null, clean(meta.phone)].filter(Boolean).join(", ") || "Ouvrez la fiche pour appeler",
        level: "TODO",
        family: "clients",
        icon: "phone",
        href: input.targetId ? `/interface/affiliation/prospection/contacts/${input.targetId}?faire=appel` : null,
        actionLabel: "Appeler",
      });
    case "PROSPECT_CALL_MISSED": {
      const phone = clean(meta.phone);
      const href = clean(meta.href);
      return view({
        title: `Appel manqué : ${clean(meta.name) ?? "numéro inconnu"}`,
        body: [meta.company !== meta.name ? clean(meta.company) : null, phone].filter(Boolean).join(", ") || "Rappelez dès que possible",
        level: "TODO",
        family: "clients",
        icon: "phone",
        href: href ?? (phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : null),
        actionLabel: href ? "Voir la fiche" : phone ? "Rappeler" : null,
      });
    }
    case "INTAKE_STARTED_NOT_SUBMITTED":
      return view({
        title: "Formulaire commencé mais pas envoyé",
        body: `${capitalize(whoRole(meta))} a ouvert le formulaire${sp(dossierRef(meta, "bail", "de", isOwner(meta)))} il y a ${plural(days(meta.days) ?? 1, "jour", "jours")} sans le terminer`,
        level: "TODO",
        family: "clients",
        icon: "form-alert",
        // Le dossier d'abord (ou la fiche, sans dossier) : on juge sur pièces s'il faut relancer ; « Relancer » y est.
        href,
        actionLabel: "Ouvrir le dossier",
      });
    case "COMPLEMENT_SUBMITTED": {
      const count = days(meta.count);
      if (meta.byNotary) {
        // Demande du notaire : c'est lui qui contrôle la réponse, l'équipe est seulement tenue au courant.
        return view({
          title: "Le client a répondu au notaire",
          body: `${capitalize(whoRole(meta))} a envoyé ${count ? plural(count, "élément demandé", "éléments demandés") : "ce qui était demandé"} au notaire${sp(dossierRef(meta, "bail", "pour", isOwner(meta)))}. C'est lui qui contrôle`,
          level: "INFO",
          family: "notaire",
          icon: "reply",
          href,
          actionLabel: "Voir le dossier",
        });
      }
      return view({
        title: "Réponse reçue : à contrôler",
        body: sentences(
          `${capitalize(whoRole(meta))} a envoyé ${count ? plural(count, "élément demandé", "éléments demandés") : "ce qui était demandé"}${sp(dossierRef(meta, "bail", "pour", isOwner(meta)))}`,
          clean(meta.diagnostics) && `Diagnostics : ${clean(meta.diagnostics)}`,
        ),
        level: "TODO",
        family: "clients",
        icon: "reply",
        href,
        actionLabel: "Contrôler la réponse",
      });
    }
    case "COMPLEMENT_NO_ANSWER":
      return view({
        title: "Pas de réponse du client",
        body: `${capitalize(whoRole(meta))} n'a pas répondu à la demande${sp(dossierRef(meta, "bail", "pour", isOwner(meta)))}, envoyée il y a ${plural(days(meta.days) ?? 1, "jour", "jours")}`,
        level: "TODO",
        family: "clients",
        icon: "clock",
        href,
        actionLabel: "Relancer",
      });
    case "DOSSIER_STALLED":
      return view({
        title: "Dossier qui n'avance plus",
        body: `${capitalize(dossierRef(meta, "dossier") ?? "le dossier")} n'a pas bougé depuis ${plural(days(meta.days) ?? 7, "jour", "jours")}${clean(meta.waitingFor) ? `. Il attend : ${clean(meta.waitingFor)}` : ""}`,
        level: "TODO",
        family: "clients",
        icon: "clock",
        href,
        actionLabel: "Ouvrir le dossier",
      });
    case "BAIL_STATUS_CHANGED":
      return view(describeStatusChange(meta, input, href));
    case "DIAGNOSTICS_TO_REVIEW": {
      const parts = [meta.toFix ? `${meta.toFix} à remplacer` : null, meta.toCheck ? `${meta.toCheck} à vérifier` : null].filter(Boolean).join(", ");
      return view({
        title: "Diagnostics à contrôler",
        body: parts
          ? `Diagnostics${sp(dossierRef(meta, "dossier", "de"))} : ${parts}`
          : `Des diagnostics${sp(dossierRef(meta, "dossier", "de"))} sont à contrôler`,
        level: "TODO",
        family: "clients",
        icon: "documents",
        href,
        actionLabel: "Voir les diagnostics",
      });
    }

    case "TENANT_REMOVAL_REQUESTED":
      return view({
        title: "Locataire à retirer",
        body: sentences(
          `${capitalize(who(meta, "le propriétaire"))} demande à retirer ${clean(meta.tenantName) ?? "son locataire"}${sp(dossierRef(meta, "bail", "de", true))}`,
          clean(meta.reason) && `« ${clean(meta.reason)} »`,
        ),
        level: "TODO",
        family: "clients",
        icon: "user",
        href,
        actionLabel: "Répondre à la demande",
      });

    // ——— Notaire ———
    case "PROVISION_MESSAGE_SENT": {
      const both = Array.isArray(meta.recipients) && meta.recipients.includes("OWNER") && meta.recipients.includes("TENANT");
      const onlyTenant = Array.isArray(meta.recipients) && !meta.recipients.includes("OWNER");
      const amount = Number(meta.provision);
      return view({
        title: "Provision demandée aux clients",
        body: `Le message automatique ${of(notaryName(meta) === "Le notaire" ? "le notaire" : notaryName(meta))} est parti ${both ? "au propriétaire et au locataire" : onlyTenant ? "au locataire" : "au propriétaire"}${sp(dossierRef(meta, "bail", "pour"))}${amount > 0 ? ` : provision de ${amount.toLocaleString("fr-FR")} €${meta.shared ? ", partagée en deux" : ""}` : ""}`,
        level: "INFO",
        family: "notaire",
        icon: "chat",
        href,
        actionLabel: "Voir le dossier",
        alert: true,
      });
    }
    case "COMPLEMENT_REQUESTED_BY_NOTAIRE": {
      const count = days(meta.count);
      return view({
        title: "Le notaire demande des documents",
        body: `${notaryName(meta)} attend ${count ? plural(count, "élément", "éléments") : "des éléments"} ${of(whoRole(meta))}${sp(dossierRef(meta, "bail", "pour", isOwner(meta)))}`,
        level: "INFO",
        family: "notaire",
        icon: "documents",
        href,
        actionLabel: "Suivre la demande",
      });
    }
    case "NOTAIRE_STALLED":
      return view({
        title: "Le notaire n'avance pas",
        body: `${notaryName(meta)} a ${dossierRef(meta, "dossier") ?? "le dossier"} depuis ${plural(days(meta.days) ?? 7, "jour", "jours")} sans avoir contacté les clients`,
        level: "TODO",
        family: "notaire",
        icon: "clock",
        href,
        actionLabel: "Relancer le notaire",
      });
    case "CHAT_UNANSWERED":
      return view({
        title: "Un client attend le notaire",
        body: `${capitalize(whoRole(meta))} a écrit à ${notaryName(meta)}${sp(dossierRef(meta, "bail", "de", isOwner(meta)) && `au sujet ${dossierRef(meta, "bail", "de", isOwner(meta))}`)} il y a ${plural(days(meta.hours) ?? 48, "heure", "heures")}, sans réponse`,
        level: "TODO",
        family: "notaire",
        icon: "chat",
        href,
        actionLabel: "Voir le dossier",
      });

    // ——— Site ———
    case "CONTACT_REQUEST": {
      const phone = clean(meta.phone);
      const email = clean(meta.email);
      return view({
        title: "Une personne demande à être rappelée",
        body: `${capitalize(who(meta, "Quelqu'un"))} a écrit depuis le site${phone || email ? ` (${phone ?? email})` : ""}${clean(meta.excerpt) ? ` : « ${clean(meta.excerpt)} »` : ""}`,
        level: "TODO",
        family: "site",
        icon: "phone",
        href: phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : email ? `mailto:${email}` : null,
        actionLabel: phone ? "Appeler" : email ? "Répondre par e-mail" : null,
      });
    }
    case "BLOG_COMMENT":
      return view({
        title: "Nouveau commentaire sur le blog",
        body: `${capitalize(who(meta, "Un lecteur"))} a commenté ${clean(meta.articleTitle) ? `« ${clean(meta.articleTitle)} »` : "un article"}${clean(meta.excerpt) ? ` : « ${clean(meta.excerpt)} »` : ""}`,
        level: "INFO",
        family: "site",
        icon: "comment",
        href: clean(meta.articleSlug) ? `/blog/${clean(meta.articleSlug)}` : null,
        actionLabel: clean(meta.articleSlug) ? "Lire le commentaire" : null,
        alert: true,
      });

    // ——— Collègues ———
    case "LEAD_CREATED": {
      const contact = clean(meta.name) ?? clean(meta.phone) ?? clean(meta.email);
      return view({
        title: `Nouveau contact ajouté par ${actor(meta, input)}`,
        body: join(contact ?? "Un contact à rappeler", contact !== clean(meta.phone) && clean(meta.phone)),
        level: "INFO",
        family: "colleagues",
        icon: "user",
        href,
        actionLabel: "Voir le contact",
      });
    }
    case "LEAD_CONVERTED":
      return view({
        title: meta.newProfilType === "LOCATAIRE" ? "Contact devenu locataire" : "Contact devenu propriétaire",
        body: join(clean(meta.clientName) ?? "Un formulaire lui a été envoyé", clean(meta.clientName) && "Un formulaire lui a été envoyé"),
        level: "INFO",
        family: "colleagues",
        icon: "user",
        href,
        actionLabel: "Voir sa fiche",
      });
    case "CLIENT_CREATED": {
      const role = roleWord(meta) ?? "propriétaire";
      if (meta.createdByForm && !meta.fromLeadConversion) {
        return view({
          title: `Nouveau ${role} inscrit sur le site`,
          body: `${capitalize(who(meta, "Une personne"))} vient de commencer un dossier. Il reste à remplir le formulaire.`,
          level: "INFO",
          family: "clients",
          icon: "user",
          href,
          actionLabel: "Voir sa fiche",
          alert: true,
        });
      }
      if (input.targetType === "BAIL" || meta.bailPropertyLabel) {
        return view({
          hidden: true,
          title: `Locataire ajouté par ${actor(meta, input)}`,
          body: join(clean(meta.clientName), where),
          level: "INFO",
          family: "colleagues",
          icon: "user",
          href,
          actionLabel: "Voir le dossier",
        });
      }
      return view({
        hidden: true,
        title: `Nouveau ${role} ajouté par ${actor(meta, input)}`,
        body: clean(meta.clientName) ?? "Fiche client créée",
        level: "INFO",
        family: "colleagues",
        icon: "user",
        href,
        actionLabel: "Voir sa fiche",
      });
    }
    case "BAIL_CREATED":
      return view({
        title: meta.createdByForm ? "Nouveau dossier créé depuis un formulaire" : `Nouveau dossier créé par ${actor(meta, input)}`,
        body: join(where ?? "Logement à préciser", clean(meta.ownerName) && `Propriétaire : ${clean(meta.ownerName)}`),
        level: "INFO",
        family: "colleagues",
        icon: "folder",
        href,
        actionLabel: "Ouvrir le dossier",
      });
    case "BAIL_DELETED":
      return view({
        title: `Dossier supprimé par ${actor(meta, input)}`,
        body: where ?? "Le dossier n'existe plus",
        level: "INFO",
        family: "colleagues",
        icon: "trash",
        href: null,
        actionLabel: null,
      });
    case "CLIENT_DELETED":
      return view({
        title: `Client supprimé par ${actor(meta, input)}`,
        body: join(clean(meta.clientName) ?? "Fiche supprimée", clean(meta.clientEmail)),
        level: "INFO",
        family: "colleagues",
        icon: "trash",
        href: null,
        actionLabel: null,
      });
    case "PROPERTY_DELETED":
      return view({
        title: `Bien supprimé par ${actor(meta, input)}`,
        body: where ?? "Le bien n'existe plus",
        level: "INFO",
        family: "colleagues",
        icon: "trash",
        href: null,
        actionLabel: null,
      });
    case "COMMENT_CREATED": {
      const excerpt = clean(meta.commentBody);
      // Seules les notes où l'on est mentionné avec @ arrivent (et elles alertent : elles vous sont adressées).
      return view({
        hidden: !meta.mention,
        alert: true,
        title: meta.mention ? `${actor(meta, input)} vous a mentionné dans une note` : `Note de ${actor(meta, input)}`,
        body: (() => {
          const quote = excerpt ? `« ${excerpt.length > 90 ? `${excerpt.slice(0, 89)}…` : excerpt} »` : "Nouvelle note";
          const entity = clean(meta.entityName);
          const context =
            meta.entityType === "bail" || meta.ownerName
              ? `Dans ${dossierRef(meta, "dossier") ?? "le dossier"}`
              : meta.entityType === "client" && entity
                ? `Sur la fiche ${of(entity)}`
                : meta.entityType === "bien" && entity
                  ? `Sur le bien ${entity}`
                  : entity
                    ? `Sur ${entity}`
                    : null;
          return context ? `${context} : ${quote}` : quote;
        })(),
        level: "INFO",
        family: "colleagues",
        icon: "comment",
        href,
        actionLabel: "Voir la note",
      });
    }

    // ——— Anciens types, plus créés (masqués de la cloche) ———
    case "PROPERTY_CREATED":
      return view({ title: "Nouveau bien créé", body: where ?? "Bien ajouté", level: "INFO", family: "colleagues", icon: "folder", href, actionLabel: "Voir le bien" });
    case "PROPERTY_UPDATED":
      return view({ title: "Bien modifié", body: where ?? "Informations du bien mises à jour", level: "INFO", family: "colleagues", icon: "folder", href, actionLabel: "Voir le bien" });
    case "CLIENT_UPDATED":
      return view({ title: "Fiche client modifiée", body: clean(meta.clientName) ?? "Informations mises à jour", level: "INFO", family: "colleagues", icon: "user", href, actionLabel: "Voir la fiche" });
    case "BAIL_UPDATED":
      return view({ title: "Dossier modifié", body: where ?? "Informations du dossier mises à jour", level: "INFO", family: "colleagues", icon: "folder", href, actionLabel: "Voir le dossier" });
    case "INTAKE_REVOKED":
      return view({ title: "Lien de formulaire désactivé", body: "Le lien envoyé au client ne fonctionne plus", level: "INFO", family: "colleagues", icon: "form-alert", href, actionLabel: null });
    case "COMPLETION_STATUS_CHANGED":
      return view({
        title: meta.entityType === "CLIENT" ? "Informations d'un client à vérifier" : "Informations d'un bien à vérifier",
        body: "Le client a complété sa fiche",
        level: "INFO",
        family: "clients",
        icon: "form",
        href,
        actionLabel: "Voir",
      });
    default:
      return view({ title: "Nouvelle notification", body: where ?? "", level: "INFO", family: "colleagues", icon: "folder", href, actionLabel: href ? "Voir" : null });
  }
}

/** Le niveau suffit-il à envoyer une alerte (téléphone, ordinateur) ? « Pour info » : seulement si la personne l'a choisi. */
export function levelAlerts(level: NotificationLevel): boolean {
  return level !== "INFO";
}
