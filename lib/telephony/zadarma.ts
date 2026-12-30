// Module serveur interne : le numéro de téléphone BailNotarie chez Zadarma.
// Documentation : https://zadarma.com/en/support/api/
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { siteUrl } from "@/lib/affiliation/format";
import { cleanPhone } from "@/lib/prospection/rules";

const API = process.env.ZADARMA_API_URL || "https://api.zadarma.com";
const env = (name: string) => process.env[name]?.trim() ?? "";
/** ZADARMA_SIP : le poste qui sonne chez nous (100 par défaut). */
const config = () => ({ key: env("ZADARMA_KEY"), secret: env("ZADARMA_SECRET"), sip: env("ZADARMA_SIP") || "100" });
export const phoneReady = () => !!config().key && !!config().secret;
export const hookUrl = () => `${siteUrl()}/api/webhooks/zadarma`;

/** PHP : hash_hmac rend du texte hexadécimal, encodé ensuite en base64. */
const sign = (text: string, secret: string) => Buffer.from(createHmac("sha1", secret).update(text).digest("hex")).toString("base64");

/** Zadarma signe trois champs, qui changent selon l'événement. */
export function validSignature(form: Record<string, string>, signature: string | null): boolean {
  const { secret } = config();
  if (!secret || !signature) return false;
  const f = (name: string) => form[name] ?? "";
  const text = form.event?.startsWith("NOTIFY_OUT_") ? f("internal") + f("destination") + f("call_start") : form.event === "NOTIFY_ANSWER" ? f("caller_id") + f("destination") + f("call_start") : f("caller_id") + f("called_did") + f("call_start");
  const [a, b] = [Buffer.from(sign(text, secret)), Buffer.from(signature)];
  return a.length === b.length && timingSafeEqual(a, b);
}

async function call<T>(method: "GET" | "POST", path: string, params: Record<string, string> = {}): Promise<T> {
  const { key, secret } = config();
  const query = new URLSearchParams(Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1))).toString();
  const signature = sign(path + query + createHash("md5").update(query).digest("hex"), secret);
  const response = await fetch(`${API}${path}${method === "GET" && query ? `?${query}` : ""}`, {
    method,
    headers: { Authorization: `${key}:${signature}`, ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    ...(method === "POST" ? { body: query } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await response.json().catch(() => null)) as (T & { status?: string; message?: string }) | null;
  if (!response.ok || data?.status !== "success") throw new Error(data?.message || `Zadarma a répondu ${response.status}`);
  return data;
}

const NOTIFICATIONS = { notify_start: "true", notify_internal: "false", notify_answer: "true", notify_end: "true", notify_out_start: "false", notify_out_end: "true" };

/** « 06 12 34 56 78 » ou un numéro étranger en « +972… », tel que Zadarma l'attend : chiffres seulement. */
export function dialable(value: string): string {
  const french = cleanPhone(value);
  if (french) return `33${french.replace(/\D/g, "").slice(1)}`;
  const digits = value.trim().replace(/^00/, "+").replace(/[\s().-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits.slice(1) : "";
}
const shown = (digits: string) => cleanPhone(`+${digits}`) || `+${digits}`;

/** Un poste, et le téléphone portable qui sonne quand il est appelé (vide : l'application Zadarma). */
export type Post = { id: string; mobile: string };
async function posts(): Promise<Post[]> {
  const { numbers } = await call<{ numbers?: Array<number | string> }>("GET", "/v1/pbx/internal/");
  return Promise.all((numbers ?? []).slice(0, 8).map(async (n) => {
    const r = await call<{ current_status?: string; type?: string; destination?: string }>("GET", "/v1/pbx/redirection/", { pbx_number: String(n) }).catch(() => null);
    return { id: String(n), mobile: r?.current_status === "on" && r.type === "phone" && r.destination ? shown(r.destination.replace(/\D/g, "")) : "" };
  }));
}
/** Le téléphone portable sonne comme pour n'importe quel appel, sans rien installer. */
export const forwardPost = (id: string, digits: string) => call("POST", "/v1/pbx/redirection/", digits ? { pbx_number: id, status: "on", type: "phone", destination: digits, condition: "always" } : { pbx_number: id, status: "off" });

/** Pourquoi un appel passé n'a pas eu de conversation, d'après ce qu'en dit Zadarma. */
export function outcome(disposition: string | undefined): string {
  const d = disposition ?? "";
  if (/no money/.test(d)) return "bloqué, crédit Zadarma insuffisant";
  if (/limit/.test(d)) return "bloqué, limite Zadarma atteinte";
  if (/busy/.test(d)) return "ligne occupée";
  if (/unallocated/.test(d)) return "numéro inexistant";
  if (/failed/.test(d)) return "l'opérateur a refusé l'appel";
  return "sans réponse";
}
/** Le dernier appel passé depuis hier, tel que Zadarma l'a compté. */
async function lastOut(): Promise<PhoneState["last"]> {
  const at = (days: number) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 19).replace("T", " ");
  const { stats } = await call<{ stats?: Array<{ callstart: string; destination: string | number; disposition: string; seconds: number; pbx_call_id?: string }> }>("GET", "/v1/statistics/pbx/", { start: at(-1), end: at(1), version: "2" });
  const row = (stats ?? []).filter((x) => x.pbx_call_id?.startsWith("out") && String(x.destination).length >= 8).sort((a, b) => (a.callstart < b.callstart ? 1 : -1))[0];
  return row && { phone: shown(String(row.destination).replace(/\D/g, "")), result: row.disposition === "answered" ? `${row.seconds} s de conversation` : outcome(row.disposition), code: row.disposition };
}

export type PhoneState = { last?: { phone: string; result: string; code: string }; state: "absent" | "erreur" | "ailleurs" | "a_brancher" | "branche"; posts?: Post[]; number?: string; balance?: string; error?: string };
export async function phoneState(): Promise<PhoneState> {
  if (!phoneReady()) return { state: "absent" };
  try {
    const [money, hook, numbers, list, last] = await Promise.all([
      call<{ balance: number; currency: string }>("GET", "/v1/info/balance/"),
      call<{ url?: string; notifications?: Record<string, string> }>("GET", "/v1/pbx/callinfo/"),
      call<{ info?: Array<{ number: string }> }>("GET", "/v1/direct_numbers/").catch(() => null),
      posts().catch(() => []),
      lastOut().catch(() => undefined),
    ]);
    const url = hook.url?.trim() ?? "";
    const on = (["notify_start", "notify_answer", "notify_end", "notify_out_end"] as const).every((k) => hook.notifications?.[k] === "true");
    const number = numbers?.info?.[0]?.number;
    return {
      state: url === hookUrl() ? (on ? "branche" : "a_brancher") : url ? "ailleurs" : "a_brancher",
      posts: list,
      ...(last ? { last } : {}),
      balance: Number(money.balance).toLocaleString("fr-FR", { style: "currency", currency: money.currency || "EUR" }),
      ...(number ? { number: cleanPhone(number) || `+${number}` } : {}),
    };
  } catch (error) {
    return { state: "erreur", error: error instanceof Error ? error.message : "inconnue" };
  }
}

/** Zadarma prévient ce site à chaque appel. Un compte ne prévient qu'un seul site à la fois. */
export async function connectPhone() {
  await call("POST", "/v1/pbx/callinfo/url/", { url: hookUrl() });
  await call("POST", "/v1/pbx/callinfo/notifications/", NOTIFICATIONS);
}

/** Fait sonner notre poste. Dès qu'on décroche, la personne est appelée avec le numéro BailNotarie. */
export async function ringThenCall(phone: string, post?: string, failures = 0) {
  const from = post || config().sip;
  const to = dialable(phone);
  // ESSAI (staging) : le même numéro passe au clavier de l'application et échoue ici. Après chaque échec, l'écriture suivante.
  const line = failures % 4 === 3 ? (await call<{ sips?: Array<{ id: string }> }>("GET", "/v1/sip/").catch(() => null))?.sips?.[0]?.id : undefined;
  const ways: Array<Record<string, string>> = [{ from, to: `+${to}`, sip: from }, { from, to }, { from, to: `00${to}`, sip: from }, { from, to, sip: line ? String(line) : from }];
  const way = failures % ways.length;
  try {
    await call("GET", "/v1/request/callback/", ways[way]);
    console.info(`[téléphone] rappel, écriture ${way + 1} acceptée`);
  } catch (error) {
    console.error(`[téléphone] rappel, écriture ${way + 1} refusée : ${error instanceof Error ? error.message : "inconnue"}`);
    // La manière documentée, plutôt que rien.
    await call("GET", "/v1/request/callback/", { from, to, sip: from });
  }
}
