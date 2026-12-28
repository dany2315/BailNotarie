// Module serveur interne : met un e-mail de l'Espace Pro en file. Le contenu est lu en base au moment de l'envoi.
import { inngest } from "@/lib/inngest/client";

export type AffiliateMailKind = "invitation" | "bienvenue" | "inscrit" | "signe" | "arret" | "verse" | "refuse" | "bilan";
export type AffiliateMail = {
  kind: AffiliateMailKind;
  affiliateId: string;
  /** invitation, inscrit, arret : le propriétaire suivi. signe : le bail. verse, refuse : le retrait. bilan : le mois (AAAA-MM). */
  id?: string;
};

export async function queueAffiliateMail(mail: AffiliateMail) {
  try {
    // Identifiant : le même e-mail demandé deux fois dans la journée ne part qu'une fois.
    await inngest.send({ id: ["pro", mail.kind, mail.affiliateId, mail.id].filter(Boolean).join("-"), name: "affiliation/mail.send", data: mail });
    return true;
  } catch (error) {
    console.error("[affiliation] e-mail non mis en file", mail.kind, mail.id, error);
    return false;
  }
}
