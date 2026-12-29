// Module serveur interne.

const PARIS = "Europe/Paris";

/** « 28 décembre », avec l'année si ce n'est pas celle en cours. */
export function frDay(date: Date | null | undefined): string {
  if (!date) return "";
  const year = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: PARIS, year: "numeric" });
  return date.toLocaleDateString("fr-FR", { timeZone: PARIS, day: "numeric", month: "long", ...(year(date) === year(new Date()) ? {} : { year: "numeric" }) });
}

/** « 28 décembre à 14 h 05 ». */
export const frMoment = (date: Date) => `${frDay(date)} à ${date.toLocaleTimeString("fr-FR", { timeZone: PARIS, hour: "numeric", minute: "2-digit" }).replace(":", " h ")}`;

/** AAAA-MM-JJ à Paris. */
// Préparé une fois : créer ce format à chaque appel est lent sur téléphone.
const PARIS_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: PARIS });
export const parisDay = (date = new Date()) => PARIS_DAY.format(date);
export const parisMonth = (date = new Date()) => parisDay(date).slice(0, 7);
export const monthName = (date = new Date()) => date.toLocaleDateString("fr-FR", { timeZone: PARIS, month: "long" });

export const euros = (cents: number) => cents / 100;
export const euroText = (cents: number) => `${(cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: cents % 100 ? 2 : 0 })}\u00a0€`;

export const siteUrl = () => (process.env.NEXT_PUBLIC_URL || "https://www.bailnotarie.fr").replace(/\/$/, "");
export const proUrl = (code: string, token?: string | null) => `${siteUrl()}/r/${code}${token ? `/${token}` : ""}`;
/** Adresse telle qu'on la lit : sans « https:// » ni « www ». */
export const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "");

export const DAY_MS = 24 * 3600 * 1000;
export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

type NamedClient = {
  persons: Array<{ firstName: string | null; lastName: string | null; email: string | null; isPrimary: boolean }>;
  entreprise: { legalName: string; name: string; email: string } | null;
};
/** Nom du propriétaire, ou son adresse tant qu'il n'a rien rempli. */
export function clientName(client: NamedClient): string {
  if (client.entreprise) return client.entreprise.legalName || client.entreprise.name || client.entreprise.email;
  const person = client.persons.find((p) => p.isPrimary) ?? client.persons[0];
  return `${person?.firstName || ""} ${person?.lastName || ""}`.trim() || person?.email || "Propriétaire";
}
export function clientEmail(client: NamedClient): string {
  return client.entreprise?.email || (client.persons.find((p) => p.isPrimary) ?? client.persons[0])?.email || "";
}
export const NAMED_CLIENT = {
  persons: { select: { firstName: true, lastName: true, email: true, isPrimary: true, phone: true } },
  entreprise: { select: { legalName: true, name: true, email: true, phone: true, siren: true, registration: true, representativeName: true } },
} as const;
