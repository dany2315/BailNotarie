/**
 * Fautes de frappe courantes dans une adresse e-mail (« gmial.com », « orange.fe »…) : proposition de correction.
 * Sans import serveur : sert aussi dans le navigateur, sans attendre de réponse.
 *
 * Prudent par construction : on ne propose qu'une messagerie grand public très proche de ce qui est tapé, jamais
 * pour un domaine connu (hotmail.be, gmx.de…), et une seule faute permise sur les noms courts (pour ne pas
 * transformer « lille.fr » en « live.fr »).
 */

/** Messageries proposées en correction. */
export const POPULAR_EMAIL_DOMAINS = [
  "gmail.com",
  "googlemail.com",
  "hotmail.com",
  "hotmail.fr",
  "outlook.com",
  "outlook.fr",
  "live.com",
  "live.fr",
  "msn.com",
  "yahoo.com",
  "yahoo.fr",
  "ymail.com",
  "orange.fr",
  "wanadoo.fr",
  "free.fr",
  "sfr.fr",
  "neuf.fr",
  "laposte.net",
  "bbox.fr",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "aol.fr",
  "gmx.fr",
  "gmx.com",
  "protonmail.com",
  "proton.me",
  "numericable.fr",
  "club-internet.fr",
  "cegetel.net",
  "noos.fr",
  "voila.fr",
];

/** Domaines réels voisins des messageries ci-dessus : jamais « corrigés ». */
const OTHER_KNOWN_DOMAINS = [
  "hotmail.be",
  "hotmail.ch",
  "hotmail.it",
  "hotmail.es",
  "hotmail.de",
  "hotmail.co.uk",
  "outlook.be",
  "outlook.de",
  "outlook.es",
  "outlook.it",
  "live.be",
  "live.ch",
  "live.ca",
  "live.it",
  "live.co.uk",
  "yahoo.be",
  "yahoo.de",
  "yahoo.es",
  "yahoo.it",
  "yahoo.ca",
  "yahoo.co.uk",
  "gmx.de",
  "gmx.net",
  "gmx.ch",
  "gmx.at",
  "web.de",
  "bluewin.ch",
  "skynet.be",
  "telenet.be",
  "videotron.ca",
  "protonmail.ch",
  "pm.me",
  "laposte.fr",
  "orange.com",
  "free.com",
  "mail.com",
];

export const KNOWN_EMAIL_DOMAINS = new Set([...POPULAR_EMAIL_DOMAINS, ...OTHER_KNOWN_DOMAINS]);

/** Fins de domaine mal tapées. */
const TLD_FIXES: Record<string, string> = {
  con: "com",
  cmo: "com",
  cpm: "com",
  xom: "com",
  vom: "com",
  comm: "com",
  coom: "com",
  om: "com",
  fe: "fr",
  frr: "fr",
  ffr: "fr",
  rf: "fr",
  fdr: "fr",
  ner: "net",
  nte: "net",
  nett: "net",
};

/** Distance d'édition avec inversion de deux lettres voisines (« gmial » → « gmail » : 1). */
function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** Partie avant et après « @ », ou null si l'adresse n'en a pas la forme. */
export function splitEmail(email: string): { local: string; domain: string } | null {
  const value = email.trim().toLowerCase();
  const at = value.lastIndexOf("@");
  if (at < 1 || at === value.length - 1) return null;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1).replace(/\.+$/, "");
  if (!domain.includes(".")) return null;
  return { local, domain };
}

/** Adresse corrigée proposée, ou null si rien ne semble mal tapé. */
export function suggestEmail(email: string): string | null {
  const parts = splitEmail(email);
  if (!parts) return null;
  const { local, domain } = parts;
  if (KNOWN_EMAIL_DOMAINS.has(domain)) return null;

  const name = domain.split(".")[0];
  const allowed = name.length >= 6 ? 2 : 1;
  let best: { domain: string; distance: number } | null = null;
  for (const candidate of POPULAR_EMAIL_DOMAINS) {
    const distance = editDistance(domain, candidate);
    if (distance > 0 && distance <= allowed && (!best || distance < best.distance)) best = { domain: candidate, distance };
  }
  if (best) return `${local}@${best.domain}`;

  // Domaine inconnu (celui d'une entreprise…) : seulement une fin manifestement mal tapée (« .con », « .fe »).
  const dot = domain.lastIndexOf(".");
  const tld = domain.slice(dot + 1);
  if (TLD_FIXES[tld]) return `${local}@${domain.slice(0, dot)}.${TLD_FIXES[tld]}`;
  return null;
}
