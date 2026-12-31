import { computeNotaryProvision, formatBailCurrency, notaryFeesShares } from "@/lib/utils/notary-cost";

/** Message envoyé au nom du notaire après l'assignation : prix du bail, provision et comment la régler. */
export function provisionMessageText(input: { rentAmount: number; shared: boolean; role: "OWNER" | "TENANT"; address?: string | null }): string {
  const { total, each } = notaryFeesShares(input.rentAmount);
  const provision = computeNotaryProvision(input.rentAmount);
  const euros = formatBailCurrency;
  const other = input.role === "OWNER" ? "votre locataire" : "le propriétaire";
  const place = input.address ? ` pour le logement situé ${input.address}` : "";
  const price = input.shared
    ? `Le prix du bail est de ${euros(total)}, tout compris. Ces frais sont partagés par moitié avec ${other} : votre part est de ${euros(each)}.`
    : `Le prix du bail est de ${euros(total)}, tout compris.`;
  const due = input.shared
    ? `Pour commencer, j'ai besoin d'une provision sur frais de ${euros(provision.total)}, elle aussi partagée en deux : ${euros(provision.each)} pour vous et ${euros(provision.each)} pour ${other}.`
    : `Pour commencer, j'ai besoin d'une provision sur frais de ${euros(provision.total)}. Elle fait partie de ce prix, ce n'est pas un supplément.`;
  const amount = input.shared ? provision.each : provision.total;
  return [
    "Bonjour,",
    `Votre dossier m'a été confié : je vais rédiger votre bail notarié${place}.`,
    price,
    due,
    `Comment la régler ? Vous allez recevoir par e-mail le RIB de l'étude, envoyé par une plateforme sécurisée réservée aux notaires. Il vous suffira de faire un virement de ${euros(amount)}.`,
    "À quoi sert-elle ? L'étude avance des frais pour votre dossier, par exemple pour obtenir des documents officiels : ce sont les « débours ». Le reste du prix rémunère le travail du notaire : ce sont les « émoluments ».",
    "Tant que la provision n'est pas réglée, je ne peux pas commencer les démarches. Dès qu'elle est reçue, je commence votre bail notarié.",
    "Une question ? Répondez-moi directement ici.",
  ].join("\n\n");
}
