import { parisDay, siteUrl } from "@/lib/affiliation/format";

/* Prospection de futurs professionnels : règles pures, partagées par l'écran et le serveur.
   Les changements passent par ./store (navigateur) et ./server. */

export const JOBS = ["Agence immobilière", "Gestionnaire", "Mandataire", "Diagnostiqueur", "Chasseur / clé en main", "Courtier en prêt", "Courtier en assurance", "Marchand de biens", "Autre"] as const;
export type Job = (typeof JOBS)[number];
export type ProspectStatus = "a_contacter" | "contacte" | "a_rappeler" | "interesse" | "inscrit" | "pas_interesse" | "stop";
export const STATUSES: ProspectStatus[] = ["a_contacter", "contacte", "a_rappeler", "interesse", "inscrit", "pas_interesse", "stop"];
export const STATUS_LABELS: Record<ProspectStatus, string> = {
  a_contacter: "À contacter",
  contacte: "Contacté",
  a_rappeler: "À rappeler",
  interesse: "Intéressé",
  inscrit: "Inscrit",
  pas_interesse: "Pas intéressé",
  stop: "Ne plus contacter",
};

export type EventKind = "import" | "email" | "whatsapp" | "appel" | "note" | "statut" | "reponse" | "ouvert" | "stop" | "inscrit" | "absence" | "ligne";
export type Social = { name: "Instagram" | "Facebook" | "LinkedIn" | "YouTube"; url: string };
/** Réponse reçue par e-mail. `from` : seulement si elle vient d'une autre adresse que celle de la fiche. */
export type MailMeta = { subject?: string; from?: string; files?: Array<{ id: string; name: string; size: number }>; quoted?: boolean; unsure?: boolean; signature?: string; social?: Social[] };
/** `more` : le message complet se lit à l'ouverture de la fiche. */
/** `time` : absent quand seul le jour est connu. */
export type ProspectEvent = { id: string; at: string; kind: EventKind; title: string; text?: string; more?: boolean; time?: string; mail?: MailMeta };
/** Les colonnes du fichier, dans l'ordre du modèle. */
export type Contact = {
  societe: string;
  metier: Job;
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  site: string;
  ville: string;
  code_postal: string;
  siret: string;
  source: string;
  source_url: string;
  collecte_le: string;
};
export type Prospect = Contact & {
  id: string;
  status: ProspectStatus;
  /** Relance décidée à la main. Les relances automatiques se lisent dans les envois. */
  relance: string | null;
  /** « À rappeler » : l'heure du rendez-vous (« 14:30 »), si elle est fixée. */
  heure: string | null;
  /** Il a répondu et attend une réponse de l'équipe. */
  waiting?: boolean;
  /** Il s'est désinscrit lui-même : l'équipe ne peut pas revenir dessus. */
  optedOut?: boolean;
  proId?: string;
  /** Date d'ajout, pour ranger la liste. Absente : ajouté à l'instant. */
  cree?: number;
  history: ProspectEvent[];
};

export type Template = { id: string; kind: "email" | "whatsapp" | "appel"; name: string; subject: string; body: string };
/** Une étape de campagne : un e-mail, ou un appel (`body` est alors le script). `delay` : jours après l'étape d'avant. */
export type Step = { subject: string; body: string; delay: number; kind?: "appel" };
export type Recipient = {
  id: string;
  company: string;
  /** Le jour de chaque étape faite, dans l'ordre. Vide : étape sautée (appel impossible sans téléphone). */
  sent: string[];
  next: string | null;
  state: "en_cours" | "fini" | "arrete";
  reason?: string;
  opened?: boolean;
  replied?: boolean;
  registered?: boolean;
};
export type Campaign = {
  /** Instant du lancement, connu une fois la campagne enregistrée. */
  time?: string;
  id: string;
  name: string;
  created: string;
  /** Le premier e-mail, puis chaque étape, figés au moment de l'envoi. */
  messages: Step[];
  recipients: Recipient[];
  status: "en_cours" | "pause" | "arrete";
};
/** Campagne commencée, pas encore lancée. */
export type CampaignDraft = {
  id: string;
  name: string;
  /** null : personne n'a encore été choisi à la main. */
  ids: string[] | null;
  messages: Array<Step & { templateId: string }> | null;
  step: number;
  at: string;
};
export type Blocked = { id: string; societe: string; ville: string; email: string; telephone: string; siret: string; at: string };

/** `day` : inscription ; `owners` : propriétaires envoyés ; `off` : compte suspendu ou refusé. */
export type KnownPro = { id: string; company: string; email: string; code?: string; day?: string; owners?: number; off?: boolean };
export type ProspectionState = {
  day: string;
  /** E-mails par jour au maximum. null : pas encore choisi, rien ne part. */
  limit: number | null;
  sender: { name: string; role: string; email: string };
  fallbacks: Record<string, string>;
  /** Boîte qui reçoit une copie de chaque réponse. */
  replyCopy: string;
  prospects: Prospect[];
  /** Personnes jamais contactées qui arrivent encore : la page s'affiche sans les attendre. */
  later?: number;
  templates: Template[];
  campaigns: Campaign[];
  drafts: CampaignDraft[];
  /** Survit à la suppression d'une fiche et aux imports. */
  blocked: Blocked[];
  /** Professionnels déjà inscrits : jamais à prospecter. */
  pros: KnownPro[];
  /** Hors production : les e-mails ne partent que vers l'équipe et les adresses d'essai. */
  testSite?: boolean;
  /** Le numéro BailNotarie est relié : « Appeler » passe par lui. */
  phone?: boolean;
};

/* ---------- Dates ---------- */

const toDate = (iso: string) => new Date(`${iso}T12:00:00Z`);
/** Les mêmes dates reviennent des milliers de fois : chacune n'est calculée qu'une fois. */
const once = <V>(compute: (key: string) => V) => {
  const known = new Map<string, V>();
  return (key: string): V => {
    let value = known.get(key);
    if (value === undefined) { if (known.size > 20_000) known.clear(); known.set(key, (value = compute(key))); }
    return value;
  };
};
const shifted = once((key) => {
  const [iso, n] = key.split(" ");
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + Number(n));
  return d.toISOString().slice(0, 10);
});
export const addDays = (iso: string, n: number) => shifted(`${iso} ${n}`);
const holidays = new Map<string, Set<string>>();
/** Les 11 jours fériés français d'une année, Pâques comprise. */
function holidaysOf(year: string) {
  let days = holidays.get(year);
  if (!days) {
    const y = Number(year), a = y % 19, b = Math.floor(y / 100), c = y % 100;
    const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
    const easter = `${year}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
    days = new Set([...["01-01", "05-01", "05-08", "07-14", "08-15", "11-01", "11-11", "12-25"].map((d) => `${year}-${d}`), ...[1, 39, 50].map((d) => addDays(easter, d))]);
    holidays.set(year, days);
  }
  return days;
}
export const isHoliday = (iso: string) => holidaysOf(iso.slice(0, 4)).has(iso);
export const isOff = (iso: string) => [0, 6].includes(toDate(iso).getUTCDay()) || isHoliday(iso);
/** Le jour même, ou le premier jour suivant qui n'est ni un week-end ni un jour férié. */
export const workday = once((iso) => {
  let d = iso;
  while (isOff(d)) d = addDays(d, 1);
  return d;
});
export const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86400000);
const DAY_MONTH = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
const PARIS_CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
/** « 14 h 05 » ou « 14 h ». */
const clock = (hhmm: string) => { const [h, m] = hhmm.split(":"); return `${Number(h)}\u00a0h${m === "00" ? "" : `\u00a0${m}`}`; };
const clockOf = once((iso) => clock(PARIS_CLOCK.format(new Date(iso))));
type Dated = Pick<ProspectEvent, "at" | "time">;
/** « 14 h 05 », vide quand l'heure n'est pas connue. */
export const eventTime = (e: Dated) => (e.time ? clockOf(e.time) : "");
/** « 29 décembre à 14 h 05 », à l'heure de Paris comme les rendez-vous. */
export const eventDate = (e: Dated) => `${longDate(e.at)}${e.time ? ` à ${clockOf(e.time)}` : ""}`;
/** « aujourd'hui à 14 h 05 », « il y a 4 jours ». */
export const eventAgo = (e: Dated, today: string) => `${relativeDay(e.at, today)}${e.time && daysBetween(e.at, today) <= 1 ? ` à ${clockOf(e.time)}` : ""}`;
const DAY_MONTH_YEAR = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const WEEK_DAY = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
export const longDate = (iso: string) => (iso.slice(0, 4) === parisDay().slice(0, 4) ? DAY_MONTH : DAY_MONTH_YEAR).format(toDate(iso)).replace(/^1 /, "1er ");
export const weekDate = (iso: string) => WEEK_DAY.format(toDate(iso)).replace(/ 1 /, " 1er ");
export const relativeDay = (iso: string, today: string) => {
  const n = daysBetween(iso, today);
  if (n === 0) return "aujourd'hui";
  if (n === 1) return "hier";
  if (n === -1) return "demain";
  if (n > 1 && n < 31) return `il y a ${n} jours`;
  if (n < -1 && n > -31) return `dans ${-n} jours`;
  return `le ${longDate(iso)}`;
};

/* ---------- Étapes d'une campagne ---------- */

export const isCall = (m?: Pick<Step, "kind">) => m?.kind === "appel";
/** Un e-mail prévu 0 jour après un appel n'a de sens que si cet appel a eu lieu. */
export const afterCall = (messages: Step[], i: number) => i > 0 && !isCall(messages[i]) && messages[i].delay === 0 && isCall(messages[i - 1]);
/** « Premier e-mail », « Relance 1 », « Premier appel », « Appel 2 ». */
export function stepName(messages: Array<Pick<Step, "kind">>, i: number) {
  const call = isCall(messages[i]);
  const before = messages.slice(0, i).filter((m) => isCall(m) === call).length;
  return call ? (before ? `Appel ${before + 1}` : "Premier appel") : before ? `Relance ${before}` : "Premier e-mail";
}
/** Date de l'étape qui suit celles déjà faites. */
export function dueDate(messages: Step[], sent: string[]) {
  const last = sent.reduce((at, day, i) => (day ? i : at), -1);
  if (last < 0 || sent.length >= messages.length) return null;
  return workday(addDays(sent[last], messages.slice(last + 1, sent.length + 1).reduce((n, m) => n + m.delay, 0)));
}
/** Attente, en minutes, entre un appel sans réponse et l'e-mail qui le suit. */
export const AFTER_CALL_MINUTES = 30;
/** La suite, une fois une étape faite. Sans téléphone, les appels et les e-mails qui en parlent sont sautés. */
export function advance(messages: Step[], done: string[], hasPhone: boolean): { sent: string[]; next: string | null; state: "en_cours" | "fini" } {
  const sent = [...done];
  while (sent.length < messages.length) {
    const i = sent.length;
    if ((isCall(messages[i]) && !hasPhone) || (afterCall(messages, i) && !sent[i - 1])) sent.push("");
    else return { sent, next: dueDate(messages, sent), state: "en_cours" };
  }
  return { sent, next: null, state: "fini" };
}

/* ---------- Coordonnées ---------- */

const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const folded = new Map<string, string>();
/** Sans accents ni majuscules, pour comparer. */
export const fold = (value: string) => {
  let text = folded.get(value);
  if (text === undefined) {
    text = plain(value);
    if (folded.size > 50_000) folded.clear();
    folded.set(value, text);
  }
  return text;
};
/** Un calcul gardé tant que l'objet dont il dépend n'a pas changé : l'état est toujours remplacé, jamais modifié. */
export function memo<K extends object, V>(compute: (key: K) => V) {
  const known = new WeakMap<K, V>();
  return (key: K): V => {
    let value = known.get(key);
    if (value === undefined) known.set(key, (value = compute(key)));
    return value;
  };
}
export const cleanEmail = (value: string) => {
  const v = value.trim().replace(/^mailto:/i, "").toLowerCase();
  return /^[^\s@;,<>]+@[^\s@;,<>]+\.[a-z]{2,}$/.test(v) ? v : "";
};
/** « +33 6 00 00 00 41 », « 600000041 » (zéro perdu par Excel) → « 06 00 00 00 41 ». */
export const cleanPhone = (value: string) => {
  let d = value.replace(/\(0\)/g, "").replace(/[^\d+]/g, "");
  if (d.startsWith("+33")) d = d.slice(3);
  else if (d.startsWith("0033")) d = d.slice(4);
  else if (/^33\d{9}$/.test(d)) d = d.slice(2);
  if (/^[1-9]\d{8}$/.test(d)) d = `0${d}`;
  return /^0[1-9]\d{8}$/.test(d) ? d.replace(/(\d{2})(?=\d)/g, "$1 ") : "";
};
export const cleanSiret = (value: string) => {
  const d = value.replace(/\D/g, "");
  return d.length === 14 ? d : "";
};
export const isMobile = (phone: string) => /^0[67]/.test(phone.replace(/\s/g, ""));
export const toJob = (value: string): Job => {
  const v = fold(value);
  const exact = JOBS.find((job) => fold(job) === v);
  if (exact) return exact;
  if (/diagnosti/.test(v)) return "Diagnostiqueur";
  if (/chasseu|cle en main|investissement locatif/.test(v)) return "Chasseur / clé en main";
  if (/assurance/.test(v)) return "Courtier en assurance";
  if (/courtier|courtage|pret|credit/.test(v)) return "Courtier en prêt";
  if (/marchand/.test(v)) return "Marchand de biens";
  if (/mandataire|agent commercial/.test(v)) return "Mandataire";
  if (/gestion|syndic|administrateur de biens|property management/.test(v)) return "Gestionnaire";
  if (/agence|immobili|estate agent/.test(v)) return "Agence immobilière";
  return "Autre";
};
export const contactName = (p: Pick<Contact, "prenom" | "nom">) => `${p.prenom} ${p.nom}`.trim();
type Named = Pick<Contact, "societe" | "prenom" | "nom" | "email" | "telephone">;
/** Le titre d'une fiche : la société, sinon la personne, sinon ce qu'on a. */
export const displayName = (p: Named) => p.societe || contactName(p) || p.email || p.telephone || "Sans nom";
/** La ligne dessous : seulement ce qui est connu, sans répéter le titre. */
export const underName = (p: Contact, city = true) => [p.societe && contactName(p), city && p.ville].filter(Boolean).join(", ");
/** « Camille Martin », « Camille » ou « Mme Martin », tel que noté pendant l'appel. */
export function splitName(value: string): Pick<Contact, "prenom" | "nom"> {
  const words = value.trim().replace(/\s+/g, " ").split(" ");
  if (/^(m|mr|mme|mlle|monsieur|madame|maître|me)\.?$/i.test(words[0])) return { prenom: "", nom: words.join(" ").slice(0, 120) };
  return { prenom: words[0].slice(0, 120), nom: words.slice(1).join(" ").slice(0, 120) };
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

/* ---------- Variables des messages ---------- */

export const VARIABLES = [
  ["prenom", "Prénom"],
  ["nom", "Nom"],
  ["societe", "Société"],
  ["metier", "Métier"],
  ["ville", "Ville"],
  ["lien_inscription", "Lien d'inscription"],
  ["expediteur", "Votre nom"],
] as const;
export type VariableKey = (typeof VARIABLES)[number][0];
export const FALLBACK_KEYS = ["prenom", "nom", "societe", "metier", "ville"] as const;
export const DEFAULT_FALLBACKS: Record<string, string> = { prenom: "", nom: "", societe: "votre société", metier: "professionnel de l'immobilier", ville: "votre ville" };

/** Un exemple quand aucun destinataire n'est choisi (écran des modèles). */
export const SAMPLE: Prospect = {
  id: "exemple", societe: "Agence Exemple", metier: "Agence immobilière", prenom: "Camille", nom: "Exemple", email: "camille@exemple.fr", telephone: "06 00 00 00 40",
  site: "", ville: "Lyon", code_postal: "69003", siret: "", source: "Site de la société", source_url: "", collecte_le: "", status: "a_contacter", relance: null, heure: null, history: [],
};

/** Ce qu'il faut pour écrire un message : la signature et les mots de secours. */
export type Writer = Pick<ProspectionState, "sender" | "fallbacks">;
const valueOf = (key: string, p: Prospect, s: Writer): string => {
  if (key === "lien_inscription") return `${siteUrl()}/pro/inscription?de=${p.id}`;
  if (key === "expediteur") return s.sender.name;
  if (key === "metier") return p.metier === "Autre" ? "" : p.metier.toLowerCase();
  return String(p[key as keyof Contact] ?? "").trim();
};
const VARIABLE = /( ?)\{\{\s*([a-z_]+)\s*\}\}/gi;
/** Remplace les variables. Sans valeur ni secours, l'espace d'avant part aussi : « Bonjour, ».
    De même quand la variable a été effacée à la main : jamais d'espace avant une virgule. */
export function fill(text: string, p: Prospect, s: Writer) {
  return text.replace(VARIABLE, (whole, space: string, raw: string) => {
    const key = raw.toLowerCase();
    if (!VARIABLES.some(([k]) => k === key)) return whole;
    const value = valueOf(key, p, s) || (s.fallbacks[key] ?? "").trim();
    return value ? space + value : "";
  }).replace(/[ \u00a0]+,/g, ",");
}
export const usedVariables = (text: string) => Array.from(new Set(Array.from(text.matchAll(VARIABLE), (m) => m[2].toLowerCase())));
/** Variables mal écrites, accolades oubliées comprises : elles partiraient telles quelles. */
export const unknownVariables = (text: string) => {
  const unknown = usedVariables(text).filter((k) => !VARIABLES.some(([v]) => v === k)).map((k) => `{{${k}}}`);
  const rest = text.replace(VARIABLE, "");
  return /\{\{|\}\}/.test(rest) ? [...unknown, "accolades {{ }} mal fermées"] : unknown;
};
export const missingFor = (text: string, p: Prospect, s: Writer) =>
  usedVariables(text).filter((k) => (FALLBACK_KEYS as readonly string[]).includes(k) && !valueOf(k, p, s));

/** D'où vient l'adresse, tel qu'écrit en bas de chaque e-mail. */
export const originSentence = (p: Contact) => {
  const source = p.source.trim();
  if (/^site/i.test(source) || !source) return source ? "Nous avons trouvé votre adresse sur votre site." : "Nous avons trouvé votre adresse dans une source publique.";
  if (/donn[ée]e? par|rencontr|salon/i.test(source)) return `Vous nous avez donné votre adresse (${source}).`;
  return `Nous avons trouvé votre adresse dans une source publique : ${source}.`;
};

/* ---------- Modèles de départ ---------- */

export const DEFAULT_TEMPLATES: Template[] = [
  {
    id: "premier", kind: "email", name: "Premier contact", subject: "Vos propriétaires et le bail notarié",
    body: `Bonjour {{prenom}},

Je vous écris car {{societe}} travaille avec des propriétaires qui louent leur bien.

BailNotarie prépare leur bail notarié en ligne. En cas de loyer impayé, il permet d'agir sans attendre un jugement.

Vous leur envoyez votre lien, nous nous occupons du reste. Vous gagnez 15 € par bail d'habitation signé, puis 20 € dès le 11e, et 25 € par bail commercial.

{{lien_inscription}}

L'inscription est gratuite. Une question ? Répondez à cet e-mail.`,
  },
  {
    id: "relance1", kind: "email", name: "Relance 1", subject: "Vos propriétaires et le bail notarié",
    body: `Bonjour {{prenom}},

Je reviens vers vous au sujet du bail notarié pour vos propriétaires.

En pratique, vous partagez un lien ou un QR code. Vous suivez chaque dossier dans votre espace, et vous retirez vos gains dès 30 €.

{{lien_inscription}}

Est-ce que cela peut intéresser {{societe}} ?`,
  },
  {
    id: "relance2", kind: "email", name: "Relance 2", subject: "Dernier message au sujet du bail notarié",
    body: `Bonjour {{prenom}},

C'est mon dernier message à ce sujet.

Si un propriétaire vous parle un jour de loyers impayés, vous pourrez lui proposer un bail notarié avec votre lien :

{{lien_inscription}}

Si ce n'est pas le bon moment, vous n'avez rien à faire.`,
  },
  {
    id: "whatsapp", kind: "whatsapp", name: "Message WhatsApp", subject: "",
    body: `Bonjour {{prenom}}, {{expediteur}} de BailNotarie. Nous préparons des baux notariés en ligne pour les propriétaires. Quand l'un des vôtres signe, {{societe}} touche 15 €. Je peux vous expliquer en deux minutes ? Si vous préférez ne plus recevoir de message, dites-le moi.`,
  },
  {
    id: "parcours1", kind: "email", name: "Parcours, jour 1", subject: "Vos locations et les loyers impayés",
    body: `Bonjour {{prenom}},

Est-ce que {{societe}} s'occupe de locations pour des propriétaires ?

Si oui, j'ai quelque chose de simple à leur proposer : signer leur bail chez un notaire, en préparant tout en ligne. En cas de loyers impayés, ce bail permet d'agir pour les récupérer sans attendre un jugement.

Vous recommandez, nous préparons le dossier et le notaire s'occupe de l'acte. {{societe}} touche 15 € par bail d'habitation signé, et 25 € par bail commercial.

Est-ce que je peux vous appeler cinq minutes dans les prochains jours ? Répondez-moi simplement avec un horaire.`,
  },
  {
    id: "appel1", kind: "appel", name: "Script, premier appel", subject: "",
    body: `Au standard
Bonjour, je cherche la personne qui s'occupe des locations. C'est au sujet du bail notarié pour vos propriétaires. Comment s'appelle-t-elle, et quand est-elle joignable ?

Ouverture
Bonjour {{prenom}}, {{expediteur}} de BailNotarie. Je vous ai écrit au sujet de vos locations. Vous avez une minute ?

Deux questions
Vous signez à peu près combien de baux par mois ?
Et vos propriétaires, est-ce qu'ils vous parlent des loyers impayés ?

La proposition
Avec un bail signé chez le notaire, si le locataire ne paie plus, le propriétaire peut faire récupérer les loyers par un commissaire de justice sans attendre un jugement. Nous préparons tout en ligne avec lui et le notaire fait l'acte. Vous, vous envoyez juste un lien. Et vous touchez 15 € par bail d'habitation signé, 25 € pour un commercial.

Conclure
Vous avez un propriétaire qui va signer bientôt ? On ouvre votre compte maintenant, ça prend deux minutes avec votre SIRET, et on lui envoie le lien ensemble.`,
  },
  {
    id: "parcours2", kind: "email", name: "Parcours, après un appel sans réponse", subject: "Vos locations et les loyers impayés",
    body: `Bonjour {{prenom}},

J'ai essayé de vous joindre par téléphone, sans succès. Voici donc l'essentiel, en trois étapes :

1. Vous envoyez votre lien à un propriétaire.
2. Il prépare son bail en ligne, et nous l'accompagnons.
3. Le bail est signé : votre commission s'affiche dans votre espace.

Vous n'avez aucun dossier à remplir. L'inscription est gratuite et sans engagement :

{{lien_inscription}}

Avez-vous un propriétaire qui signe un bail ce mois-ci ? Je peux regarder son cas avec vous.`,
  },
  {
    id: "appel2", kind: "appel", name: "Script, deuxième appel", subject: "",
    body: `Ouverture
Bonjour {{prenom}}, {{expediteur}} de BailNotarie. J'ai essayé de vous joindre il y a quelques jours, et je vous ai envoyé un e-mail sur le bail notarié. Je vous dérange ?

La question
Est-ce que vous avez un propriétaire qui signe un bail en ce moment ?

La proposition
Son bail se prépare en ligne et se signe chez le notaire. Si le locataire ne paie plus, il peut agir sans attendre un jugement. Vous envoyez un lien, nous faisons le reste, et vous touchez 15 € par bail d'habitation signé, 25 € pour un commercial.

Conclure
On ouvre votre compte maintenant ? Il me faut votre SIRET, ça prend deux minutes.

Message vocal
Bonjour {{prenom}}, {{expediteur}} de BailNotarie. Je vous appelle au sujet du bail notarié pour vos propriétaires. Vous pouvez me rappeler à ce numéro ou répondre à mon e-mail. Bonne journée.`,
  },
  {
    id: "parcours3", kind: "email", name: "Parcours, dernier e-mail", subject: "Je m'arrête là",
    body: `Bonjour {{prenom}},

Je ne veux pas vous déranger : c'est mon dernier message.

Le jour où un propriétaire vous parle de loyers impayés, pensez au bail notarié. Votre compte s'ouvre ici :

{{lien_inscription}}

Et si une autre personne s'occupe des locations chez {{societe}}, pouvez-vous me donner son nom ?`,
  },
  {
    id: "recap", kind: "email", name: "Récap, après un oui", subject: "Votre compte BailNotarie Pro",
    body: `Bonjour {{prenom}},

Merci pour notre échange. Voici l'essentiel :

1. Vous envoyez votre lien à un propriétaire qui met son bien en location.
2. Il prépare son bail en ligne, et nous l'accompagnons jusqu'au notaire.
3. Le bail est signé : votre commission s'affiche dans votre espace.

Vous touchez 15 € par bail d'habitation signé, puis 20 € dès le 11e, et 25 € par bail commercial. Vous n'avez aucun dossier à remplir.

Pour commencer, créez votre compte ici. Il vous faut votre SIRET, et cela prend deux minutes :

{{lien_inscription}}

L'inscription est gratuite et sans engagement. Une question ? Répondez à cet e-mail.`,
  },
  {
    id: "relance_oui", kind: "email", name: "Relance, une semaine après un oui", subject: "Votre compte BailNotarie Pro vous attend",
    body: `Bonjour {{prenom}},

Nous avons échangé sur le bail notarié pour vos propriétaires, et votre compte n'est pas encore créé.

Vous l'ouvrez ici, en deux minutes, avec votre SIRET :

{{lien_inscription}}

Ensuite, vous envoyez votre lien à un propriétaire, et nous préparons son bail avec lui. Vous touchez 15 € par bail d'habitation signé, et 25 € par bail commercial.

Quelque chose vous bloque ? Répondez à cet e-mail, je vous aide.`,
  },
];
/** L'e-mail envoyé à une personne intéressée, tel que l'équipe l'a modifié dans Modèles. */
export const recapOf = (s: Pick<ProspectionState, "templates">) => s.templates.find((t) => t.id === "recap") ?? DEFAULT_TEMPLATES.find((t) => t.id === "recap")!;
/** L'e-mail proposé quand une personne intéressée ne s'est toujours pas inscrite. */
export const nudgeOf = (s: Pick<ProspectionState, "templates">) => s.templates.find((t) => t.id === "relance_oui") ?? DEFAULT_TEMPLATES.find((t) => t.id === "relance_oui")!;
/** Le parcours proposé à chaque nouvelle campagne : jours 1, 2, 2, 5 et 7. */
export const DEFAULT_PATH: Array<[templateId: string, delay: number]> = [["parcours1", 0], ["appel1", 1], ["parcours2", 0], ["appel2", 3], ["parcours3", 2]];

/** Ce que la recherche lit dans une fiche. */
export const searchText = memo((p: Prospect) => ({ text: plain(`${p.societe} ${p.prenom} ${p.nom} ${p.email} ${p.ville} ${p.code_postal} ${p.metier}`), phone: p.telephone.replace(/\s/g, "") }));
/** Les villes des contacts, avec leur nombre, dans l'ordre alphabétique. */
export const citiesOf = memo((prospects: Prospect[]) => {
  const seen = new Map<string, { value: string; label: string; count: number }>();
  for (const p of prospects) if (p.ville) { const value = fold(p.ville); const c = seen.get(value); if (c) c.count++; else seen.set(value, { value, label: p.ville, count: 1 }); }
  return Array.from(seen.values()).sort((a, b) => FRENCH.compare(a.label, b.label));
});
const FRENCH = new Intl.Collator("fr");

const CONTACT_KINDS: EventKind[] = ["email", "whatsapp", "appel"];
/** Dernière chose faite ou reçue (l'import et les ouvertures ne comptent pas s'il y a mieux). */
export const lastAction = (p: Prospect) => p.history.find((e) => e.kind !== "ouvert") ?? p.history[0];
export const lastContact = (p: Prospect) => p.history.find((e) => CONTACT_KINDS.includes(e.kind));

const same = (a: Pick<Contact, "email" | "telephone" | "siret" | "societe" | "ville">, b: Pick<Contact, "email" | "telephone" | "siret" | "societe" | "ville">): string | null => {
  if (a.email && a.email === b.email) return "même e-mail";
  if (a.siret && a.siret === b.siret) return "même SIRET";
  if (a.telephone && a.telephone === b.telephone) return "même téléphone";
  if (a.societe && a.ville && fold(a.societe) === fold(b.societe) && fold(a.ville) === fold(b.ville)) return "même société et même ville";
  return null;
};
export const findSame = same;
export const matchesBlocked = (p: Prospect, b: Blocked) => !!same(p, b);

export const CALL_RESULTS = [
  ["absent", "Pas de réponse", "La suite continue"],
  ["interesse", "Intéressé", "Il reçoit le récap et son lien d'inscription"],
  ["envoi", "Il envoie un propriétaire", "Il revient dans une semaine si rien n'arrive"],
  ["rappeler", "À rappeler", "Vous choisissez le jour et l'heure"],
  ["refus", "Pas intéressé", "Plus rien ne part. On réessaie dans 6 mois"],
  ["numero", "Mauvais numéro", "Le numéro est retiré de sa fiche"],
  ["stop", "Ne plus contacter", "Plus aucun appel ni e-mail, même après un import"],
] as const;
export type CallResult = (typeof CALL_RESULTS)[number][0];
/* ---------- Envois ---------- */

/** Après « Pas de réponse », faut-il demander quand rappeler ? Non si une campagne s'en charge, ou si un oui attend déjà sa relance. */
export function asksWhenBack(p: Prospect, s: ProspectionState): boolean {
  if (p.status === "inscrit") return true;
  return p.status !== "interesse" && !callStep(p.id, s) && !runs(p.id, s);
}
const runs = (id: string, s: ProspectionState) => { const next = autoNext(id, s); return !!next && next.campaign.status !== "pause"; };
/** Les jours proposés, toujours ouvrés et différents : la veille d'un week-end, on lit la date au lieu de « Demain ». */
export function backDays(day: string, partner = false): Array<{ day: string; label: string }> {
  const first = workday(addDays(day, 1));
  const second = workday(addDays(first, 1));
  const name = (d: string, near: number, label: string) => ({ day: d, label: d === addDays(day, near) ? label : upper(weekDate(d)) });
  return [name(first, 1, "Demain"), name(second, 2, "Dans 2 jours"), partner ? { day: workday(addDays(day, FIRST_OWNER_DAYS)), label: "Dans un mois" } : { day: "", label: "Pas de rappel" }];
}
/** L'envoi n'est ouvert qu'une fois les réglages remplis. */
export const canSend = (s: Pick<ProspectionState, "sender" | "limit">) => !!s.sender.email && !!s.limit;
const prosIndex = memo((pros: ProspectionState["pros"]) => {
  const emails = new Map<string, number>();
  const companies = new Map<string, number>();
  pros.forEach((p, i) => { if (!emails.has(p.email)) emails.set(p.email, i); if (!companies.has(fold(p.company))) companies.set(fold(p.company), i); });
  return { emails, companies };
});
export const knownPro = (c: Pick<Contact, "email" | "societe">, s: Pick<ProspectionState, "pros">) => {
  const { emails, companies } = prosIndex(s.pros);
  const at = Math.min((c.email ? emails.get(c.email) : undefined) ?? Infinity, companies.get(fold(c.societe)) ?? Infinity);
  return s.pros[at] as ProspectionState["pros"][number] | undefined;
};
/** Numéro français pour wa.me : « 06 00 00 00 41 » → « 33600000041 ». */
export const whatsappUrl = (phone: string, text: string) => `https://wa.me/33${phone.replace(/\D/g, "").slice(1)}?text=${encodeURIComponent(text)}`;

/** Prochaine relance automatique, si la personne est dans un envoi en cours. */
const inCampaign = memo((campaigns: Campaign[]) => {
  const found = new Map<string, { c: Campaign; r: Recipient }>();
  for (const c of campaigns) if (c.status !== "arrete") for (const r of c.recipients) if (r.state === "en_cours" && r.next && !found.has(r.id)) found.set(r.id, { c, r });
  return found;
});
export const autoNext = (id: string, s: ProspectionState) => {
  const at = inCampaign(s.campaigns).get(id);
  if (!at) return null;
  const { c, r } = at;
  return { date: expectedDate(c.id, id, s) ?? (r.next! < s.day ? s.day : r.next!), campaign: c, step: r.sent.length };
};
export const RECENT_DAYS = 7;
const place = (c: Pick<Contact, "societe" | "ville">) => (c.societe && c.ville ? `${fold(c.societe)}|${fold(c.ville)}` : "");
const blockedKeys = memo((blocked: Blocked[]) => new Set(blocked.flatMap((b) => [b.email && `e:${b.email}`, b.siret && `s:${b.siret}`, b.telephone && `t:${b.telephone}`, place(b) && `p:${place(b)}`])));
export const isBlocked = (p: Prospect, s: Pick<ProspectionState, "blocked">) => {
  if (p.status === "stop") return true;
  if (!s.blocked.length) return false;
  const keys = blockedKeys(s.blocked);
  return (!!p.email && keys.has(`e:${p.email}`)) || (!!p.siret && keys.has(`s:${p.siret}`)) || (!!p.telephone && keys.has(`t:${p.telephone}`)) || (!!place(p) && keys.has(`p:${place(p)}`));
};

/** Pourquoi une personne ne recevra pas l'envoi. */
export function splitRecipients(ps: Prospect[], s: ProspectionState) {
  const ok: Prospect[] = [];
  const out: Array<{ p: Prospect; reason: string }> = [];
  const seen = new Set<string>();
  for (const p of ps) {
    const recent = lastContact(p);
    let reason = "";
    if (isBlocked(p, s)) reason = "Ne plus contacter";
    else if (p.status === "inscrit" || knownPro(p, s)) reason = "Déjà professionnel affilié";
    else if (!p.email) reason = "Sans e-mail";
    else if (p.status === "pas_interesse") reason = "Pas intéressé";
    else if (p.status === "interesse" || p.status === "a_rappeler" || p.waiting) reason = "Déjà en discussion avec vous";
    else if (inCampaign(s.campaigns).has(p.id)) reason = "Déjà dans une campagne en cours";
    else if (recent && daysBetween(recent.at, s.day) < RECENT_DAYS) reason = `Contacté il y a moins de ${RECENT_DAYS} jours`;
    else if (seen.has(p.email)) reason = "Doublon : même e-mail";
    if (reason) out.push({ p, reason });
    else { ok.push(p); seen.add(p.email); }
  }
  return { ok, out };
}

const parisHour = (at = new Date()) => Number(at.toLocaleString("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }));
/** On n'écrit pas la nuit : de 8 h à 19 h, à l'heure de Paris. */
export const sendingHours = (at = new Date()) => parisHour(at) >= 8 && parisHour(at) < 19;
/** Quand part l'e-mail qui suit un appel noté maintenant. Trop tard le soir : le lendemain ouvré. */
export const afterCallMail = () => { const at = new Date(Date.now() + AFTER_CALL_MINUTES * 60_000); return sendingHours(at) && !isOff(parisDay(at)) ? `L'e-mail suivant part tout seul dans ${AFTER_CALL_MINUTES} minutes.` : "L'e-mail suivant part tout seul le prochain jour ouvré, à 9 h."; };
/** Premier jour où un e-mail peut encore partir. */
export const sendDay = (day: string) => workday(day === parisDay() && parisHour() >= 19 ? addDays(day, 1) : day);

/** E-mails partis ce jour-là, écrits un par un compris. */
const sentOn = (s: ProspectionState, day: string) => Math.max(sentByCampaigns(s.campaigns, day), s.prospects.reduce((n, p) => n + p.history.filter((e) => e.kind === "email" && e.at === day).length, 0));
const sentByCampaigns = (campaigns: Campaign[], day: string) => campaigns.reduce((n, c) => n + c.recipients.reduce((m, r) => m + r.sent.filter((d, i) => d === day && !isCall(c.messages[i])).length, 0), 0);
const dueOn = (campaigns: Campaign[], day: string, late = false) => campaigns.reduce((n, c) => n + (c.status !== "en_cours" ? 0 : c.recipients.filter((r) => r.state === "en_cours" && r.next && !isCall(c.messages[r.sent.length]) && (workday(r.next) === day || (late && r.next < day))).length), 0);
type Planned = { key: string; sent: string[]; messages: Step[]; phone: boolean; next: string };
/** Rejoue les jours à venir dans le même ordre que le serveur : la date réelle de la prochaine étape de chacun, si chaque appel est fait le jour dit. */
function simulate(s: ProspectionState, extra: Planned[] = []) {
  const phones = new Set(s.prospects.filter((p) => p.telephone).map((p) => p.id));
  const people: Planned[] = [...s.campaigns].reverse().filter((c) => c.status === "en_cours")
    .flatMap((c) => c.recipients.filter((r) => r.state === "en_cours" && r.next).map((r) => ({ key: `${c.id}/${r.id}`, sent: r.sent, messages: c.messages, phone: phones.has(r.id), next: r.next as string })))
    .concat(extra);
  const dates = new Map<string, string>();
  let day = sendDay(s.day);
  // Chacun attend sa date, rangé par jour ; puis son tour, rangé par étape : seules les personnes concernées sont relues.
  const later = new Map<string, number[]>();
  const ready: number[][] = [];
  const wait = (i: number) => { const list = later.get(people[i].next); if (list) list.push(i); else later.set(people[i].next, [i]); };
  const done = (i: number) => {
    const x = people[i];
    if (!dates.has(x.key)) dates.set(x.key, day);
    const { sent, next } = advance(x.messages, [...x.sent, day], x.phone);
    if (next) people[i] = { ...x, sent, next };
    return !!next;
  };
  people.forEach((_, i) => wait(i));
  const total = new Set(people.map((x) => x.key)).size;
  for (let guard = 0; dates.size < total && guard < 2000; guard++) {
    // Les appels d'abord : l'e-mail qui suit un appel part le même jour.
    const touched = new Set<number>();
    for (const [at, list] of Array.from(later)) {
      if (at > day) continue;
      later.delete(at);
      for (const i of list) {
        let more = true;
        while (more && people[i].next <= day && isCall(people[i].messages[people[i].sent.length])) more = done(i);
        if (!more) continue;
        if (people[i].next > day) wait(i);
        else { const step = people[i].sent.length; (ready[step] ??= []).push(i); touched.add(step); }
      }
    }
    touched.forEach((step) => ready[step].sort((a, b) => a - b));
    let room = Math.max(0, (s.limit ?? Infinity) - (day === s.day ? sentOn(s, day) : 0));
    const leaving: number[] = [];
    // Les personnes les plus avancées dans leur campagne partent d'abord.
    for (let step = ready.length - 1; step >= 0 && room > 0; step--) if (ready[step]?.length) { const go = ready[step].splice(0, room); room -= go.length; leaving.push(...go); }
    for (const i of leaving) if (done(i)) wait(i);
    day = workday(addDays(day, 1));
  }
  return dates;
}
const schedules = new WeakMap<ProspectionState, Map<string, string>>();
/** Date prévue de la prochaine étape d'une personne, limite par jour comprise. */
export function expectedDate(campaignId: string, id: string, s: ProspectionState) {
  let dates = schedules.get(s);
  if (!dates) schedules.set(s, (dates = simulate(s)));
  return dates.get(`${campaignId}/${id}`) ?? null;
}
/** Combien de premiers e-mails partent chaque jour. Ce qui est déjà prévu passe avant, retards compris. */
export function plan(people: Prospect[], s: ProspectionState, messages: Step[]) {
  const count = people.length;
  const dates = simulate(s, people.map((p, i) => ({ key: `nouveau/${i}`, sent: [], messages, phone: !!p.telephone, next: s.day })));
  const days = new Map<string, number>();
  for (let i = 0; i < count; i++) { const day = dates.get(`nouveau/${i}`); if (day) days.set(day, (days.get(day) ?? 0) + 1); }
  return Array.from(days, ([day, n]) => ({ day, count: n })).sort((x, y) => x.day.localeCompare(y.day));
}

/** Un e-mail se corrige tant qu'il n'est parti chez personne. Le script d'un appel, à tout moment. */
export const canEditMessage = (c: Campaign, i: number) => c.status !== "arrete" && c.recipients.some((r) => r.state === "en_cours") && (isCall(c.messages[i]) || !c.recipients.some((r) => r.sent.length > i));
/** Prochains départs d'une campagne, jour par jour. */
export function departures(c: Campaign, s: ProspectionState) {
  const days = new Map<string, number[]>();
  if (c.status === "en_cours") for (const r of c.recipients) {
    if (r.state !== "en_cours" || !r.next) continue;
    const day = expectedDate(c.id, r.id, s) ?? r.next;
    const n = days.get(day) ?? c.messages.map(() => 0);
    n[r.sent.length]++;
    days.set(day, n);
  }
  return Array.from(days, ([day, steps]) => ({ day, steps, count: steps.reduce((a, b) => a + b, 0) })).sort((x, y) => x.day.localeCompare(y.day));
}
export const campaignStats = (c: Campaign) => ({
  total: c.recipients.length,
  reached: c.recipients.filter((r) => r.sent.some(Boolean)).length,
  opened: c.recipients.filter((r) => r.opened).length,
  replied: c.recipients.filter((r) => r.replied).length,
  registered: c.recipients.filter((r) => r.registered).length,
  mails: c.recipients.reduce((n, r) => n + r.sent.filter((d, i) => d && !isCall(c.messages[i])).length, 0),
  calls: c.recipients.reduce((n, r) => n + r.sent.filter((d, i) => d && isCall(c.messages[i])).length, 0),
  pending: c.recipients.filter((r) => r.state === "en_cours").length,
});

/** « jeudi 7 janvier à 14 h 30 », ou « aujourd'hui à 14 h ». */
export function meetingDate(day: string, heure: string | null, today: string) {
  const n = daysBetween(today, day);
  return `${n === 0 ? "aujourd'hui" : n === 1 ? "demain" : n === -1 ? "hier" : weekDate(day)}${heure ? ` à ${clock(heure)}` : ""}`;
}

/* ---------- À faire aujourd'hui ---------- */

export type Task = { p: Prospect; kind: "message" | "rdv" | "appel"; why: string; /** Sans la note, déjà affichée à part sur la fiche. */ short?: string; verb: "repondre" | "appeler" | "ecrire" | "relancer" | "noter" | "ouvrir" };
/** Il a appelé notre numéro, et personne n'a encore noté la suite. */
const calledUs = (p: Prospect) => (p.history[0]?.kind === "ligne" && !p.history[0].title.startsWith("Appel passé") && !notedDuring(p, p.history[0]) ? p.history[0] : null);
/** Noté avant d'avoir raccroché : la fin de l'appel arrive après la note, et ne demande plus rien. */
function notedDuring(p: Prospect, line: ProspectEvent) {
  const [, min, sec] = line.title.match(/, (?:(\d+) min)? ?(?:(\d+)(?: s)?)?$/) ?? [];
  const from = Date.parse(line.time ?? "") - (Number(min ?? 0) * 60 + Number(sec ?? 0) + 30) * 1000;
  return p.history.some((e) => e.kind === "appel" && Date.parse(e.time ?? "") >= from);
}
/** Le dernier appel où quelqu'un a décroché, tant que personne n'a dit ce qu'il a donné. */
function toNote(p: Prospect) {
  const line = p.history.find((e) => e.kind === "ligne" || e.kind === "appel" || e.kind === "statut");
  return line?.kind === "ligne" && /^Appel (passé|reçu), \d/.test(line.title) && !notedDuring(p, line) ? line : null;
}
/** L'étape « Appel » où en est une personne, même si sa date n'est pas encore arrivée. */
export function callStep(id: string, s: Pick<ProspectionState, "campaigns">) {
  for (const c of s.campaigns) {
    if (c.status === "arrete") continue;
    const r = c.recipients.find((x) => x.id === id && x.state === "en_cours");
    if (r && isCall(c.messages[r.sent.length])) return { c, r, step: r.sent.length };
  }
  return null;
}
/** Ce qu'il faut savoir avant de parler à cette personne : la dernière chose que l'équipe a écrite sur elle. */
export const lastNote = (p: Prospect) => p.history.find((e) => !!e.text && (e.kind === "note" || e.kind === "appel" || (e.kind === "statut" && /à rappeler/i.test(e.title))));

/** Un partenaire inscrit qui n'a encore recommandé personne revient dans la liste après ce délai. */
export const FIRST_OWNER_DAYS = 30;
/** Un « pas intéressé » peut être rappelé après ce délai. */
export const RETRY_DAYS = 182;
/** Intéressé mais pas inscrit : une relance par e-mail est proposée après ce délai. */
export const NUDGE_DAYS = 7;
const partners = memo((pros: ProspectionState["pros"]) => new Map(pros.map((x) => [x.id, x])));
export const partnerOf = (p: Prospect, s: Pick<ProspectionState, "pros">) => (p.proId ? partners(s.pros).get(p.proId) : undefined);
const upper = (text: string) => text.replace(/^./, (c) => c.toUpperCase());

/** Un partenaire inscrit : faut-il l'appeler aujourd'hui, et pourquoi. */
function partnerTask(p: Prospect, s: ProspectionState): Task | null {
  const pro = partnerOf(p, s);
  if (pro?.off) return null;
  const none = !!pro && !pro.owners;
  const verb = p.telephone ? "appeler" : p.email ? "ecrire" : "ouvrir";
  if (p.relance) {
    if (p.relance > s.day) return null;
    const promised = /à rappeler/i.test(p.history.find((e) => e.kind === "appel" || e.kind === "statut")?.title ?? "");
    if (promised) return { p, kind: "rdv", verb, why: `${p.relance < s.day ? "En retard, prévu " : "Rendez-vous "}${meetingDate(p.relance, p.heure, s.day)}` };
    return none ? { p, kind: "appel", verb, why: "Inscrit, toujours aucun propriétaire envoyé" } : null;
  }
  if (!none || !pro?.day || daysBetween(pro.day, s.day) < FIRST_OWNER_DAYS) return null;
  return { p, kind: "appel", verb, why: `Inscrit ${relativeDay(pro.day, s.day)}, aucun propriétaire envoyé` };
}

/** Une action de l'équipe, à la différence de ce qui part tout seul. */
const byHand = (e: ProspectEvent) => (e.kind === "appel" || e.kind === "whatsapp" || e.kind === "statut" || e.kind === "stop" || e.kind === "email") && /^e(?!rreur)/.test(e.id);
export type Done = { p: Prospect; what: string };

/** Calculé une fois par changement : le menu, la page du jour et les fiches s'en servent ensemble. */
export const todayTasks = memo((s: ProspectionState) => {
  const replies: Task[] = [];
  const meetings: Task[] = [];
  const calls: Task[] = [];
  const writes: Task[] = [];
  /** Les rendez-vous des jours suivants. */
  let soon = 0;
  const done: Array<Done & { at: string }> = [];
  const due = new Map<string, { c: Campaign; r: Recipient }>();
  for (const c of s.campaigns) if (c.status === "en_cours") for (const r of c.recipients) if (r.state === "en_cours" && r.next && r.next <= s.day && isCall(c.messages[r.sent.length])) due.set(r.id, { c, r });
  const add = (t: Task) => void (t.kind === "message" ? (t.verb === "repondre" ? replies : writes) : t.kind === "rdv" ? meetings : calls).push(t);
  const taskFor = (p: Prospect): Task | null => {
    if (p.status === "stop") return null;
    // Une réponse passe avant tout, même après un refus ou une inscription.
    if (p.waiting) {
      const reply = p.history.find((e) => e.kind === "reponse");
      return { p, kind: "message", verb: "repondre", why: reply?.text || (reply?.mail?.files ? "Il a envoyé une pièce jointe." : "Il a répondu.") };
    }
    const talked = toNote(p);
    if (talked) {
      if (p.status === "a_rappeler" && p.relance && p.relance > s.day) soon++;
      return { p, kind: "appel", verb: "noter", why: `${talked.title}, ${eventAgo(talked, s.day)}. Dites ce que ça a donné` };
    }
    if (p.status === "inscrit") return partnerTask(p, s);
    const verb = p.telephone ? "appeler" : p.email ? "ecrire" : "ouvrir";
    const rang = p.telephone ? calledUs(p) : null;
    if (p.status === "a_rappeler" && p.relance) {
      if (p.relance > s.day) {
        soon++;
        // Il a appelé avant le jour prévu : l'appel reste à noter.
        return rang && { p, kind: "appel", verb, why: `${rang.title}, ${eventAgo(rang, s.day)}` };
      }
      const said = p.history.find((e) => (e.kind === "appel" || e.kind === "statut") && /à rappeler/i.test(e.title))?.text;
      const when = meetingDate(p.relance, p.heure, s.day);
      const short = p.relance < s.day ? `En retard, prévu ${when}` : upper(when);
      return { p, kind: "rdv", verb, short, why: `${short}${said ? `. ${said}` : ""}` };
    }
    const call = due.get(p.id);
    if (call && p.telephone && p.status !== "pas_interesse") {
      const { c, r } = call;
      const late = r.next! < s.day ? `, prévu ${relativeDay(r.next!, s.day)}` : "";
      const day = r.sent.reduce((at, d, i) => (d && !isCall(c.messages[i]) ? d : at), "");
      const mail = day && (p.history.find((e) => e.kind === "email" && e.at === day) ?? { at: day });
      return { p, kind: "appel", verb: "appeler", why: `${stepName(c.messages, r.sent.length)}${late}${mail ? `. E-mail envoyé ${eventAgo(mail, s.day)}` : ""}` };
    }
    if (rang) return { p, kind: "appel", verb, why: `${rang.title}, ${eventAgo(rang, s.day)}` };
    if (!p.relance || p.relance > s.day) return null;
    const kind = verb === "ecrire" ? "message" : "appel";
    if (p.status === "pas_interesse") return { p, kind, verb, why: "Pas intéressé il y a 6 mois. À réessayer" };
    if (p.status === "interesse") {
      const since = p.history.find((e) => /intéressé/i.test(e.title) && (e.kind === "appel" || e.kind === "statut"));
      const mail = p.history.find((e) => e.kind === "email" || e.kind === "whatsapp");
      if (p.email) return { p, kind: "message", verb: "relancer", why: `Intéressé, pas encore inscrit${mail && (!since || mail.at >= since.at) ? `. Dernier message ${eventAgo(mail, s.day)}` : since ? `. Il a dit oui ${eventAgo(since, s.day)}` : ""}` };
      return { p, kind, verb, why: `Intéressé${since ? ` ${daysBetween(since.at, s.day) ? `depuis ${plural(daysBetween(since.at, s.day), "jour")}` : "aujourd'hui"}` : ""}, pas encore inscrit` };
    }
    const last = lastContact(p);
    const line = p.history.find((e) => e.kind === "ligne");
    return { p, kind, verb, why: line && !(last && last.at > line.at) ? `${line.title}, ${eventAgo(line, s.day)}` : last ? `${last.kind === "email" ? "E-mail envoyé" : last.kind === "whatsapp" ? "WhatsApp envoyé" : last.title}${last.kind === "appel" ? "," : ""} ${eventAgo(last, s.day)}${last.kind === "appel" ? "" : ", sans réponse"}` : "À recontacter aujourd'hui" };
  };
  for (const p of s.prospects) {
    const task = taskFor(p);
    if (task) { add(task); continue; }
    if (p.history[0]?.at !== s.day) continue;
    const e = p.history.find((x) => x.at < s.day || byHand(x));
    if (e && e.at === s.day) done.push({ p, at: e.time ?? "", what: e.kind === "email" ? "Vous avez écrit" : e.kind === "whatsapp" ? "WhatsApp envoyé" : upper(e.title.replace(/^(Appel|Statut) : /, "")) });
  }
  // Ceux qui ont appelé, puis les intéressés et les inscrits, puis les campagnes, les plus en retard d'abord.
  const rank = ({ p }: Task) => (calledUs(p) ? 0 : p.status === "interesse" ? 1 : p.status === "inscrit" ? 2 : 3);
  const since = ({ p }: Task) => p.relance ?? due.get(p.id)?.r.next ?? "";
  calls.sort((a, b) => rank(a) - rank(b) || since(a).localeCompare(since(b)));
  // À l'heure dite d'abord ; ceux sans heure ensuite.
  const slot = ({ p }: Task) => `${p.relance} ${p.heure ?? "99"}`;
  meetings.sort((a, b) => slot(a).localeCompare(slot(b)));
  const tasks = [...replies, ...writes, ...meetings, ...calls];
  return { tasks, byId: new Map(tasks.map((t) => [t.p.id, t])), waiting: replies.length, done: done.sort((a, b) => b.at.localeCompare(a.at)) as Done[], soon, autoToday: isOff(s.day) ? 0 : dueOn(s.campaigns, s.day, true), sentToday: sentOn(s, s.day) };
});

/* ---------- La situation d'une personne ---------- */

export type Do = "repondre" | "noter" | "appeler" | "ecrire" | "relancer" | "note" | "deplacer" | "rappel" | "relien" | "lien" | "campagne" | "numero" | "reprendre";
/** Ce qu'il faut faire maintenant, pourquoi, et les seules actions utiles : trois au plus. `lead` : la première est à faire. */
export type Situation = { title: string; why: string; actions: Do[]; lead: boolean };

export function situation(p: Prospect, s: ProspectionState): Situation {
  const make = (title: string, why: string, actions: Do[], lead = true): Situation => {
    // Sans téléphone, l'action principale devient « ajouter un numéro » ; ailleurs, le bouton disparaît.
    const kept = actions.flatMap((a, i): Do[] => (a === "appeler" && !p.telephone ? (i === 0 ? ["numero"] : []) : (a === "ecrire" || a === "lien") && !p.email ? [] : [a]));
    return { title, why: why && !/[.!?…»]$/.test(why) ? `${why}.` : why, actions: kept, lead: lead && kept[0] !== "note" };
  };
  const task = todayTasks(s).byId.get(p.id);
  const why = task?.short ?? task?.why ?? "";
  if (p.optedOut) return make("Ne plus contacter", "Cette personne s'est désinscrite. Personne ne peut annuler ce choix à sa place", ["note"]);
  if (isBlocked(p, s)) return make("Ne plus contacter", "Aucun appel, aucun e-mail. Un import ne la remettra pas dans la liste", ["note"]);
  if (p.waiting) return make("Lui répondre", "", ["repondre", "appeler", "note"]);
  if (task?.verb === "noter") return make("Noter l'appel", why, ["noter", "appeler", "ecrire"]);
  if (p.status === "inscrit") {
    if (task) return make(task.kind === "rdv" ? "L'appeler" : "L'aider à envoyer son premier propriétaire", why, ["appeler", "lien", "note"]);
    const pro = partnerOf(p, s);
    if (p.relance && p.relance > s.day) return make(`Le rappeler ${meetingDate(p.relance, p.heure, s.day)}`, pro?.owners ? `${plural(pro.owners, "propriétaire envoyé", "propriétaires envoyés")}` : "Aucun propriétaire envoyé pour l'instant", ["appeler", "deplacer", "note"], false);
    if (pro?.off) return make("Rien à faire", "Son compte partenaire est suspendu ou refusé", ["note"]);
    return pro?.owners ? make("Rien à faire pour l'instant", `${plural(pro.owners, "propriétaire envoyé", "propriétaires envoyés")}`, ["appeler", "ecrire", "note"], false)
      : make("Attendre son premier propriétaire", "S'il n'envoie personne, vous le rappelez 1 mois après son inscription", ["appeler", "lien", "note"], false);
  }
  if (p.status === "pas_interesse") return task ? make("Réessayer", why, ["appeler", "ecrire", "note"]) : make("Rien à faire", p.relance ? `À réessayer le ${longDate(p.relance)}` : "Plus rien ne part pour cette personne", ["reprendre", "note"], false);
  if (p.status === "a_rappeler" && p.relance) return task ? make("L'appeler", why, ["appeler", "deplacer", "note"]) : make(`Le rappeler ${meetingDate(p.relance, p.heure, s.day)}`, p.heure ? "Une alerte vous prévient 10 minutes avant" : "", ["appeler", "deplacer", "note"], false);
  if (p.status === "interesse" && task?.verb === "relancer") return make("Le relancer", why, ["relancer", "appeler", "note"]);
  if (p.status === "interesse" && p.email && !task && p.relance) return make("Attendre son inscription", `S'il n'est pas encore inscrit, vous pourrez le relancer par e-mail le ${longDate(p.relance)}`, ["appeler", "relien", "note"], false);
  if (p.status === "interesse") return make("L'aider à s'inscrire", task ? why : p.relance ? `S'il n'est pas encore inscrit, vous le rappelez le ${longDate(p.relance)}` : "", ["appeler", "relien", "note"]);
  if (task) return task.verb === "ecrire" ? make("Lui écrire", why, ["ecrire", "rappel", "note"]) : make("L'appeler", why, ["appeler", "ecrire", "note"]);
  const auto = autoNext(p.id, s);
  if (auto) {
    const call = isCall(auto.campaign.messages[auto.step]);
    return make("Rien à faire pour l'instant", auto.campaign.status === "pause" ? `« ${auto.campaign.name} » est en pause : rien ne part` : call ? `${stepName(auto.campaign.messages, auto.step)} à passer le ${longDate(auto.date)}` : `Un e-mail part tout seul le ${longDate(auto.date)}, sauf s'il répond avant`, ["appeler", "ecrire", "note"], false);
  }
  const last = lastContact(p);
  if (p.relance) return make(`Le recontacter le ${longDate(p.relance)}`, last ? `Dernier contact ${eventAgo(last, s.day)}` : "", ["appeler", "ecrire", "note"], false);
  // Appelé, mais personne n'a décroché et rien n'est noté : ce n'est pas « jamais contacté ».
  const tried = p.history.find((e) => e.kind === "ligne");
  if (!last && tried) return make("Choisir la suite", `${tried.title}, ${eventAgo(tried, s.day)}`, ["appeler", p.email ? "campagne" : "rappel", "note"]);
  if (!last) return p.email ? make("Le mettre dans une campagne", p.telephone ? "Jamais contacté" : "Jamais contacté. Sans numéro, il ne recevra que les e-mails", ["campagne", p.telephone ? "appeler" : "numero", "note"]) : make("L'appeler", p.telephone ? "Jamais contacté, sans adresse e-mail" : "Ni e-mail ni téléphone : complétez ses coordonnées", ["appeler", "note"]);
  return make("Choisir la suite", `Dernier contact ${eventAgo(last, s.day)}, sans réponse`, ["rappel", "appeler", "note"], false);
}

/* ---------- Import et export ---------- */

export const FIELDS = [
  ["societe", "Société"],
  ["metier", "Métier"],
  ["prenom", "Prénom"],
  ["nom", "Nom"],
  ["email", "E-mail"],
  ["telephone", "Téléphone"],
  ["site", "Site"],
  ["ville", "Ville"],
  ["code_postal", "Code postal"],
  ["siret", "SIRET"],
  ["source", "Source"],
  ["source_url", "Adresse de la source"],
  ["collecte_le", "Trouvé le"],
  ["notes", "Notes"],
] as const;
export type Field = (typeof FIELDS)[number][0];

/** Lit un CSV ou des lignes collées depuis un tableur : « ; », « , » ou tabulation, guillemets compris. */
export function parseTable(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const first = (() => { let q = false; let out = ""; for (const c of text) { if (c === '"') q = !q; if (c === "\n" && !q) { if (out.trim()) break; out = ""; continue; } if (!q) out += c; } return out; })();
  const count = (c: string) => first.split(c).length - 1;
  const sep = count("\t") ? "\t" : count(";") >= count(",") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (c === sep) { row.push(cell.trim()); cell = ""; }
    else if (c === "\n") { row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((r) => r.some(Boolean));
}

/** Les fichiers enregistrés par Excel en France ne sont pas toujours en UTF-8. */
export function decode(buffer: ArrayBuffer) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buffer); } catch { return new TextDecoder("windows-1252").decode(buffer); }
}

const ALIASES: Record<Field, string[]> = {
  societe: ["societe", "entreprise", "raison sociale", "nom societe", "nom de la societe", "nom entreprise", "enseigne", "agence", "company", "nom commercial"],
  metier: ["metier", "activite", "categorie", "profession", "type"],
  prenom: ["prenom", "first name"],
  nom: ["nom", "nom de famille", "last name", "nom contact"],
  email: ["email", "e mail", "mail", "courriel", "adresse email", "adresse e mail", "adresse mail"],
  telephone: ["telephone", "tel", "portable", "mobile", "numero", "phone", "numero de telephone"],
  site: ["site", "site web", "site internet", "website", "url"],
  ville: ["ville", "commune", "city"],
  code_postal: ["code postal", "cp", "postal code"],
  siret: ["siret", "n siret", "numero siret"],
  source: ["source", "origine", "provenance"],
  source_url: ["source url", "url source", "lien source", "adresse de la source"],
  collecte_le: ["collecte le", "date de collecte", "trouve le", "date"],
  notes: ["notes", "note", "commentaire", "commentaires", "remarque", "remarques"],
};
const byName = (header: string): Field | "" => (Object.keys(ALIASES) as Field[]).find((f) => ALIASES[f].includes(fold(header))) ?? "";
export const looksLikeHeader = (row: string[]) => row.filter((c) => byName(c)).length >= Math.min(2, row.length);
const byContent = (values: string[]): Field | "" => {
  const filled = values.filter(Boolean);
  const most = (test: (v: string) => boolean) => filled.length > 0 && filled.filter(test).length > filled.length / 2;
  if (most((v) => !!cleanEmail(v))) return "email";
  if (most((v) => !!cleanSiret(v) && v.replace(/[\d\s]/g, "") === "")) return "siret";
  if (most((v) => !!cleanPhone(v))) return "telephone";
  if (most((v) => /^\d{5}$/.test(v))) return "code_postal";
  if (most((v) => /^(https?:\/\/|www\.)\S+$/i.test(v))) return "site";
  if (most((v) => toJob(v) !== "Autre" && JOBS.some((j) => fold(j) === fold(v)))) return "metier";
  return "";
};
/** « M », « Mme » : une civilité, jamais un nom de société. */
const isTitle = (v: string) => /^(m|mr|mme|mlle|monsieur|madame|mademoiselle)\.?$/i.test(v.trim());
/** Devine à quoi sert chaque colonne, par son titre puis par son contenu. */
export function guessMapping(rows: string[][], header: boolean): Array<Field | ""> {
  const width = Math.max(...rows.map((r) => r.length));
  const body = header ? rows.slice(1) : rows;
  const used = new Set<string>();
  const take = (f: Field | "") => (f && !used.has(f) ? (used.add(f), f) : "");
  const named = Array.from({ length: width }, (_, i) => take(header ? byName(rows[0][i] ?? "") : ""));
  const mapping = named.map((f, i) => f || take(byContent(body.slice(0, 50).map((r) => r[i] ?? ""))));
  // Sans titre, la première colonne de texte restante est presque toujours la société.
  if (!used.has("societe")) {
    const i = mapping.findIndex((f, k) => !f && body.some((r) => /[a-z]/i.test(r[k] ?? "") && !isTitle(r[k] ?? "")));
    if (i >= 0) mapping[i] = "societe";
  }
  return mapping;
}

const keysOf = (c: Pick<Contact, "email" | "telephone" | "siret" | "societe" | "ville">): Array<[key: string, why: string]> => [
  ...(c.email ? [[`e:${c.email}`, "même e-mail"] as [string, string]] : []),
  ...(c.siret ? [[`s:${c.siret}`, "même SIRET"] as [string, string]] : []),
  ...(c.telephone ? [[`t:${c.telephone}`, "même téléphone"] as [string, string]] : []),
  ...(c.societe && c.ville ? [[`v:${fold(c.societe)}|${fold(c.ville)}`, "même société et même ville"] as [string, string]] : []),
];

export type ImportLine = { line: number; contact: Contact; notes: string; kind: "nouveau" | "doublon" | "bloque" | "incomplet"; why: string; existing?: string };
export function classify(rows: string[][], header: boolean, mapping: Array<Field | "">, defaultSource: string, s: ProspectionState): ImportLine[] {
  const body = header ? rows.slice(1) : rows;
  // Une table par clé : un fichier de plusieurs milliers de lignes reste immédiat.
  const known = new Map<string, string>();
  for (const p of s.prospects) for (const [k] of keysOf(p)) if (!known.has(k)) known.set(k, p.id);
  const stopped = new Set([...s.blocked, ...s.prospects.filter((p) => p.status === "stop")].flatMap((b) => keysOf(b).map(([k]) => k)));
  const kept = new Set<string>();
  return body.map((row, i) => {
    const raw = (f: Field) => { const k = mapping.indexOf(f); return k < 0 ? "" : (row[k] ?? "").trim(); };
    const contact: Contact = {
      societe: isTitle(raw("societe")) ? "" : raw("societe"), metier: raw("metier") ? toJob(raw("metier")) : "Autre", prenom: raw("prenom"), nom: raw("nom"), email: cleanEmail(raw("email")), telephone: cleanPhone(raw("telephone")),
      site: raw("site"), ville: raw("ville"), code_postal: raw("code_postal").replace(/^(\d{4})$/, "0$1"), siret: cleanSiret(raw("siret")), source: raw("source") || defaultSource, source_url: raw("source_url"), collecte_le: raw("collecte_le"),
    };
    const base = { line: i + (header ? 2 : 1), contact, notes: raw("notes") };
    const broken = [raw("email") && !contact.email && "e-mail illisible", raw("telephone") && !contact.telephone && "téléphone illisible", raw("siret") && !contact.siret && "SIRET illisible"].filter(Boolean).join(", ");
    // Le blocage passe avant tout le reste : il ne doit jamais dépendre d'une ligne complète.
    const keys = keysOf(contact);
    if (keys.some(([k]) => stopped.has(k))) return { ...base, kind: "bloque", why: "Ne plus contacter" };
    if (!contact.societe && !contactName(contact)) return { ...base, kind: "incomplet", why: "Il manque la société ou la personne" };
    if (!contact.email && !contact.telephone) return { ...base, kind: "incomplet", why: broken ? `Aucun moyen de le joindre : ${broken}` : "Ni e-mail ni téléphone" };
    if (knownPro(contact, s)) return { ...base, kind: "doublon", why: "Déjà professionnel affilié" };
    const old = keys.find(([k]) => known.has(k));
    if (old) return { ...base, kind: "doublon", why: `Déjà dans la liste : ${old[1]}`, existing: known.get(old[0]) };
    const twice = keys.find(([k]) => kept.has(k));
    if (twice) return { ...base, kind: "doublon", why: `Deux fois dans le fichier : ${twice[1]}` };
    keys.forEach(([k]) => kept.add(k));
    return { ...base, kind: "nouveau", why: broken ? `Ignoré : ${broken}` : "" };
  });
}

const csvCell = (value: string) => {
  // Une cellule qui commence par = + - @ serait exécutée comme une formule par le tableur.
  const safe = /^[=+\-@\t]/.test(value) ? `'${value}` : value;
  return /[;"\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const HEADERS = FIELDS.map(([k]) => k as string);
export const toCsv = (ps: Prospect[], s: ProspectionState) =>
  "\uFEFF" + [
    [...HEADERS, "statut", "prochaine_relance"].join(";"),
    ...ps.map((p) => [...FIELDS.map(([k]) => (k === "notes" ? p.history.filter((e) => e.kind === "note").map((e) => e.text).join("\n") : p[k])), STATUS_LABELS[p.status], autoNext(p.id, s)?.date ?? [p.relance, p.heure].filter(Boolean).join(" ")].map((v) => csvCell(String(v ?? ""))).join(";")),
  ].join("\r\n");
export const MODEL_CSV = "\uFEFF" + [HEADERS.join(";"), "Agence Exemple;Agence immobilière;Camille;Exemple;camille@exemple.fr;06 00 00 00 40;https://exemple.fr;Lyon;69003;;Site de la société;https://exemple.fr/contact;2026-12-28;Gère une centaine de lots"].join("\r\n");
