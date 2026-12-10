/**
 * Le domaine d'une adresse e-mail peut-il recevoir des e-mails ? Question posée au DNS (enregistrement MX), sans
 * rien envoyer ni contacter la messagerie : gratuit et immédiat. Ne dit pas si la boîte elle-même existe.
 */
import { promises as dns } from "dns";
import { KNOWN_EMAIL_DOMAINS, splitEmail, suggestEmail } from "@/lib/utils/email-suggest";

export type EmailDomainCheck = "ok" | "no-mail-server" | "unknown";

const TIMEOUT_MS = 2500;
const CACHE_MS = 60 * 60 * 1000;
const cache = new Map<string, { at: number; result: EmailDomainCheck }>();

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })), TIMEOUT_MS))]);
}

/** Le nom n'existe pas, ou existe sans aucune adresse : définitif. Les autres erreurs (délai, panne) : on ne sait pas. */
const isMissing = (error: unknown) => ["ENOTFOUND", "ENODATA"].includes((error as { code?: string })?.code ?? "");

async function lookup(domain: string): Promise<EmailDomainCheck> {
  try {
    const mx = await withTimeout(dns.resolveMx(domain));
    // « MX nul » (un seul enregistrement vide) : le domaine déclare ne recevoir aucun e-mail.
    const usable = mx.filter((record) => record.exchange && record.exchange !== ".");
    if (usable.length > 0) return "ok";
    if (mx.length > 0) return "no-mail-server";
  } catch (error) {
    if (!isMissing(error)) return "unknown";
  }
  // Pas de MX : la messagerie peut être sur l'adresse du domaine lui-même (règle de repli des e-mails).
  try {
    const addresses = await withTimeout(dns.resolve4(domain));
    return addresses.length > 0 ? "ok" : "no-mail-server";
  } catch (error) {
    if (!isMissing(error)) return "unknown";
  }
  try {
    const addresses = await withTimeout(dns.resolve6(domain));
    return addresses.length > 0 ? "ok" : "no-mail-server";
  } catch (error) {
    return isMissing(error) ? "no-mail-server" : "unknown";
  }
}

export async function checkEmailDomain(email: string): Promise<EmailDomainCheck> {
  const parts = splitEmail(email);
  if (!parts) return "no-mail-server";
  if (KNOWN_EMAIL_DOMAINS.has(parts.domain)) return "ok";
  const cached = cache.get(parts.domain);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.result;
  const result = await lookup(parts.domain);
  if (result !== "unknown") cache.set(parts.domain, { at: Date.now(), result });
  return result;
}

export interface EmailInputCheck {
  /** Adresse corrigée proposée (faute de frappe probable), ou null. */
  suggestion: string | null;
  domain: EmailDomainCheck;
}

export async function checkEmailInput(email: string): Promise<EmailInputCheck> {
  return { suggestion: suggestEmail(email), domain: await checkEmailDomain(email) };
}
