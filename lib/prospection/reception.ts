// Module serveur interne : réception des réponses par Resend. Lire un message reçu demande une clé « accès complet »
// (RESEND_INBOUND_API_KEY). Elle sert aussi à envoyer la prospection : la clé habituelle est limitée à bailnotarie.fr.
import { Resend } from "resend";
import { siteUrl } from "@/lib/affiliation/format";
import { fold } from "./rules";

/** Où en est la réception : `active`, ou la première chose qui manque. */
export type ReceptionState = "active" | "adresse" | "cle" | "domaine" | "attente" | "webhook" | "inconnu";

export const inboundClient = () => (process.env.RESEND_INBOUND_API_KEY ? new Resend(process.env.RESEND_INBOUND_API_KEY) : null);
/** david@exemple.fr → reponses.exemple.fr : un sous-domaine à part, la boîte habituelle du domaine n'est pas touchée. */
export const replyDomain = (sender: string) => (sender.includes("@") ? `reponses.${sender.split("@")[1].toLowerCase()}` : "");

/** Chaque personne a son adresse de réponse : on sait qui répond, même depuis une autre boîte. */
export const replyAddress = (prospectId: string, sender: { name: string; email: string }) =>
  `${fold(sender.name).split(" ")[0] || "equipe"}+${prospectId}@${replyDomain(sender.email)}`;
export function prospectIdIn(addresses: string[]): string | null {
  for (const a of addresses) {
    const found = /\+([a-z0-9-]{4,60})@reponses\./i.exec(a);
    if (found) return found[1].toLowerCase();
  }
  return null;
}

const cache = new Map<string, { at: number; state: ReceptionState }>();
async function read(sender: string): Promise<ReceptionState> {
  const domain = replyDomain(sender);
  if (!domain) return "adresse";
  const client = inboundClient();
  if (!client) return "cle";
  const { data, error } = await client.domains.list();
  if (error || !data) return error && /restricted|api.?key/i.test(`${error.name} ${error.message}`) ? "cle" : "inconnu";
  const found = data.data.find((d) => d.name.toLowerCase() === domain);
  if (!found) return "domaine";
  if (found.status !== "verified" || found.capabilities?.receiving !== "enabled") return "attente";
  const hooks = await client.webhooks.list();
  if (hooks.error || !hooks.data) return "inconnu";
  const mine = `${siteUrl()}/api/webhooks/resend`.replace("://www.", "://");
  return hooks.data.data.some((h) => h.status === "enabled" && h.endpoint.replace("://www.", "://") === mine && h.events?.includes("email.received")) ? "active" : "webhook";
}
/** Gardé en mémoire quelques minutes : une campagne ne redemande pas à chaque e-mail. */
export async function receptionState(sender: string, fresh = false): Promise<ReceptionState> {
  const known = cache.get(sender);
  if (!fresh && known && Date.now() - known.at < (known.state === "active" ? 10 : 1) * 60_000) return known.state;
  const state = await read(sender).catch((error): ReceptionState => { console.error("[prospection] réception non vérifiée", error); return "inconnu"; });
  // Une panne passagère ne ferme pas une réception qui marchait.
  if (state === "inconnu" && known?.state === "active") return "active";
  cache.set(sender, { at: Date.now(), state });
  return state;
}
