import { fold } from "./rules";

/* Lecture d'une réponse reçue : ce que la personne a écrit, sans le message cité en dessous. */

const QUOTES = [
  // « Le lun. 29 déc. 2026 à 10:12, David <…> a écrit : », parfois coupé sur plusieurs lignes.
  /^[ \t>]*Le (?:(?!\n\s*\n)[\s\S]){5,300}?a\s+écrit\s*:/m,
  /^[ \t>]*On (?:(?!\n\s*\n)[\s\S]){5,300}?wrote\s*:/m,
  /^[ \t]*-{2,}\s*(?:Message d.origine|Message transféré|Original Message|Forwarded message).*$/im,
  /^[ \t]*_{8,}\s*$/m,
  /^[ \t*]*(?:De|From)[ \t\u00a0*]*:.*\n[ \t*]*(?:Envoyé|Sent|Date|À|To)[^\n:]*:/m,
];

/** Sépare la réponse du message cité. Une réponse écrite sous la citation est gardée. */
export function splitReply(raw: string): { text: string; quoted: string } {
  const all = raw.replace(/\r\n?/g, "\n").replace(/\u200b|\ufeff/g, "").trim();
  const at = Math.min(...QUOTES.map((q) => all.search(q)).map((i) => (i < 0 ? all.length : i)));
  const clean = (s: string) => s.split("\n").filter((l) => !/^\s*>/.test(l)).join("\n").replace(/^\s*(Envoyé de(puis)? mon|Sent from my|Télécharger Outlook pour|Obtenir Outlook pour|Get Outlook for) .*$/gim, "").replace(/\n{3,}/g, "\n\n").trim();
  const text = clean(all.slice(0, at));
  if (text) return { text, quoted: all.slice(at).trim() };
  return { text: clean(all) || all, quoted: "" };
}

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
