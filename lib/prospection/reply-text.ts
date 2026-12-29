import { fold, type Social } from "./rules";

/* Lecture d'une réponse reçue : ce que la personne a écrit, sans le message cité en dessous. */

const QUOTES = [
  // « Le lun. 29 déc. 2026 à 10:12, David <…> a écrit : », parfois coupé sur plusieurs lignes.
  /^[ \t>]*Le (?:(?!\n\s*\n)[\s\S]){5,300}?a\s+écrit\s*:/m,
  /^[ \t>]*On (?:(?!\n\s*\n)[\s\S]){5,300}?wrote\s*:/m,
  /^[ \t]*-{2,}\s*(?:Message d.origine|Message transféré|Original Message|Forwarded message).*$/im,
  /^[ \t]*_{8,}\s*$/m,
  /^[ \t*]*(?:De|From)[ \t\u00a0*]*:.*\n[ \t*]*(?:Envoyé|Sent|Date|À|To)[^\n:]*:/m,
];

/** Retire ce que la version texte d'un e-mail ajoute (images, adresses répétées, étoiles), surtout dans les signatures. */
function tidy(text: string): string {
  return text
    .replace(/\[(?:image|cid):[^\]]*\](?:\s*<https?:[^>]*>)?/gi, "")
    .replace(/(\S+@\S+)[ \t]*<\1>/g, "$1")
    .replace(/[ \t]*<(?:(?:mailto|tel):[^>]*|\+?[\d\s.()-]{6,})>/gi, "")
    .replace(/<(https?:\/\/[^>\s]+)>/gi, (_, url: string, at: number, all: string) => {
      const before = all.slice(Math.max(0, at - 120), at);
      const host = url.replace(/^https?:\/\/(www\.)?/i, "").split(/[/?#]/)[0].toLowerCase();
      // Lien sans texte (logo), ou dont l'adresse est déjà écrite juste avant : inutile. Sinon, on garde l'adresse.
      return /(?:^|\n[ \t]*\n)[ \t]*$/.test(before) || (before.trimEnd().split("\n").pop() ?? "").toLowerCase().includes(host) ? "" : url;
    })
    .replace(/(^|\s)\*(\S(?:[^*\n]*\S)?)\*(?=[\s.,;:!?]|$)/gm, "$1$2")
    .replace(/[ \t]+$/gm, "");
}

const INVISIBLE = /[\u00ad\u034f\u061c\u180e\u200b-\u200f\u2060-\u2064\ufeff]/g;
const PHONE = /(?:\+\d{2,3}[ .-]?|\b0)[1-9](?:[ .-]?\d{2}){4}\b/;
const NETWORKS: Array<[Social["name"], RegExp]> = [["Instagram", /instagram\.com/i], ["Facebook", /(facebook|fb)\.com/i], ["LinkedIn", /linkedin\.com/i], ["YouTube", /(youtube\.com|youtu\.be)/i]];

/** Où commence la signature : « -- », ou un dernier bloc de lignes courtes avec des coordonnées. */
function signatureAt(raw: string): number {
  const dashes = raw.search(/^--[ \t]*$/m);
  if (dashes > 0 && raw.slice(0, dashes).trim()) return dashes;
  // On remonte depuis la fin : dans le doute, une ligne reste dans le message plutôt que dans la signature.
  const breaks = Array.from(raw.matchAll(/\n[ \t]*\n/g), (m) => m.index).reverse();
  const signs = (s: string) => [/\[(image|cid):/i, PHONE, /\S+@\S+\.\w+/, /https?:\/\/|www\./i, /\b\d{5}\s+[A-ZÀ-Ý]/].filter((r) => r.test(s)).length;
  let found = raw.length;
  for (const at of breaks) {
    const before = tidy(raw.slice(0, at)).trim();
    const lines = tidy(raw.slice(at, found)).split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    // « Voici mes coordonnées : » annonce une vraie réponse, pas une signature.
    if (!before || before.endsWith(":") || lines.length > 12 || lines.some((l) => l.includes("?") || l.length > 90 || l.split(/\s+/).length > 10)) break;
    if (signs(raw.slice(at, found)) < (found === raw.length ? 2 : 1)) break;
    found = at;
  }
  return found;
}

/** Sépare la réponse, la signature et le message cité. Une réponse écrite sous la citation est gardée. */
export function splitReply(raw: string): { text: string; signature: string; social: Social[]; quoted: string } {
  const all = raw.replace(/\r\n?/g, "\n").replace(INVISIBLE, "").trim();
  const at = Math.min(...QUOTES.map((q) => all.search(q)).map((i) => (i < 0 ? all.length : i)));
  const own = (s: string) => s.split("\n").filter((l) => !/^\s*>/.test(l)).join("\n").replace(/^\s*(Envoyé de(puis)? mon|Sent from my|Télécharger Outlook pour|Obtenir Outlook pour|Get Outlook for) .*$/gim, "").trim();
  const clean = (s: string) => tidy(s).replace(/\n{3,}/g, "\n\n").trim();
  const mine = own(all.slice(0, at));
  const cut = signatureAt(mine);
  const text = clean(mine.slice(0, cut));
  if (!text) return { text: clean(own(all)) || clean(all), signature: "", social: [], quoted: "" };
  const tail = mine.slice(cut).replace(/^\s*--[ \t]*\n/, "");
  const urls = Array.from(tail.matchAll(/https?:\/\/[^\s<>)\]]+/gi), (m) => m[0]);
  const social = NETWORKS.flatMap(([name, test]) => { const url = urls.find((u) => test.test(u.split("/")[2] ?? "")); return url ? [{ name, url }] : []; });
  const signature = clean(tail).split("\n").map((l) => l.trim()).filter((l) => l && !social.some((n) => l === n.url)).join("\n");
  return { text, signature, social, quoted: all.slice(at).trim() };
}

/** Le message cité, sans ses chevrons, ni l'en-tête et le pied de page de nos e-mails. */
export const cleanQuoted = (raw: string) =>
  tidy(raw.replace(INVISIBLE, "").replace(/^[ \t]*(?:>[ \t]?)+/gm, "").replace(/^[ \t]*-{5,}[ \t]*$/gm, "").replace(/(a\s+écrit\s*:)[\s\S]{0,1500}?BailNotarie\s*<[^>]*>\s*Espace\s+Pro\b/, "$1"))
    .replace(/^.*de\s+BailNotarie,\s+vous\s+a\s+écrit\s+cet\s+e-mail\.[\s\S]{0,900}?58 rue de Monceau, 75008 Paris(?:\s+https:\/\/www\.google\.\S+)?/m, "")
    .replace(/^[ \t]+/gm, "").replace(/\n{3,}/g, "\n\n").trim();

/** Message d'absence envoyé par une machine : ce n'est pas une vraie réponse. */
export function isAutoReply(headers: Record<string, unknown>, subject: string): boolean {
  const h = new Map(Object.entries(headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v).toLowerCase()]));
  const auto = h.get("auto-submitted");
  if (auto && !auto.startsWith("no")) return true;
  if (h.has("x-autoreply") || h.has("x-autorespond") || /auto.?reply/.test(h.get("precedence") ?? "")) return true;
  return /^\s*(réponse automatique|automatic reply|auto(matic)?[- ]?reply|out of office|absence du bureau|message d.absence)/i.test(subject);
}

const STOP = /^(stop|stop merci|stop svp|desinscription|desinscrire|desinscrivez moi|me desinscrire|desabonnement|desabonner|desabonnez moi|me desabonner|unsubscribe|ne plus me contacter|ne me contactez plus|merci de me desinscrire|merci de ne plus me contacter|veuillez me desinscrire|veuillez ne plus me contacter)$/;
/** Une demande d'arrêt sans ambiguïté, seule sur sa ligne. Dans le doute : non, l'équipe lira. */
export function asksToStop(text: string): boolean {
  const lines = text.split("\n").map(fold).filter((l) => l && !/^(bonjour|bonsoir|madame|monsieur)( monsieur| madame)?$/.test(l));
  return STOP.test(lines[0] ?? "");
}
