// Module serveur interne : Zadarma ne prévient qu'un seul site. Le vrai site passe à la staging les appels qui la concernent.

/** « connu » : le numéro appartient aussi à un prospect du vrai site. */
export const RELAY_HEADER = "x-bailnotarie-relais";
const STAGING = "https://staging.bailnotarie.fr/api/webhooks/zadarma";
/** Vide partout sauf sur le vrai site : un appel transmis n'est jamais retransmis. */
export const relayUrl = () => process.env.ZADARMA_RELAY_URL?.trim() || (process.env.VERCEL_ENV === "production" ? STAGING : "");

export type Relayed = { taken: boolean; caller_name?: string };

/** L'autre site prend-il cet appel ? Sans réponse claire, il reste ici : un appel n'est jamais perdu. */
export async function relay(form: Record<string, string>, signature: string, known: boolean): Promise<Relayed> {
  try {
    const response = await fetch(relayUrl(), {
      method: "POST",
      // La signature de Zadarma suit : l'autre site a la même clé et la vérifie.
      headers: { signature, [RELAY_HEADER]: known ? "connu" : "inconnu" },
      body: new URLSearchParams(form),
      cache: "no-store",
      // Pendant la sonnerie, Zadarma attend le nom.
      signal: AbortSignal.timeout(form.event === "NOTIFY_START" ? 3_000 : 8_000),
    });
    const answer = (await response.json()) as Partial<Relayed>;
    return { taken: response.ok && answer.taken === true, ...(typeof answer.caller_name === "string" ? { caller_name: answer.caller_name } : {}) };
  } catch (error) {
    console.error(`[téléphone] l'autre site ne répond pas : ${error instanceof Error ? error.message : "inconnue"}`);
    return { taken: false };
  }
}
