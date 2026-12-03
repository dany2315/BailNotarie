import * as React from "react";
import { EmailLayout, Title, Lead, Actions, KeyValues, NumberedList } from "./_shared/layout";

/** Détail facultatif d'une notification : de quoi il s'agit, en un coup d'œil, sans ouvrir l'interface. */
export interface NotificationEmailDetails {
  /** Repères : client, bien, demande… (intitulé, valeur). */
  facts?: Array<[string, string]>;
  /** Intitulé au-dessus de la liste. */
  listTitle?: string;
  /** Ce qui est arrivé, ligne par ligne : « État des risques (ERP) » — « 2 fichiers ». */
  items?: Array<{ title: string; text?: string }>;
  /** Ce qu'on attend de l'équipe. */
  lead?: string;
  /** Libellé du bouton. */
  actionLabel?: string;
}

interface MailNotificationProps extends NotificationEmailDetails {
  userName?: string | null;
  notificationMessage: string;
  interfaceUrl: string;
}

/** Objet : le message de la notification lui-même, plutôt qu'un objet générique. */
export function notificationSubject(notificationMessage: string) {
  const text = (notificationMessage || "").replace(/\s+/g, " ").trim();
  if (!text) return "Nouvelle notification BailNotarie";
  return text.length > 90 ? `${text.slice(0, 89)}…` : text;
}

/** Notification de l'interface, envoyée à un membre de l'équipe. */
export default function MailNotification({ notificationMessage, interfaceUrl, facts, listTitle, items, lead, actionLabel }: MailNotificationProps) {
  return (
    <EmailLayout preview={notificationMessage} reference={["Interface", "Notification"]} footerNote="Notification interne BailNotarie">
      <Title>{notificationMessage}</Title>
      {facts && facts.length > 0 && <KeyValues rows={facts} />}
      {items && items.length > 0 && (
        <>
          {listTitle && <Lead small strong>{listTitle}</Lead>}
          <NumberedList items={items} />
        </>
      )}
      <Lead small>{lead || "Le détail est dans l'interface, sur la fiche concernée."}</Lead>
      <Actions primary={{ label: actionLabel || "Ouvrir dans l'interface", href: interfaceUrl }} />
    </EmailLayout>
  );
}

MailNotification.PreviewProps = {
  userName: "Laetitia",
  notificationMessage: "Réponse reçue — Thomas Bernard a envoyé 3 pièces et 1 information",
  interfaceUrl: "https://www.bailnotarie.fr/interface/notifications",
  facts: [
    ["Client", "Thomas Bernard (propriétaire)"],
    ["Bien", "12 rue des Lilas, 75011 Paris"],
    ["Demande", "de l'équipe, envoyée le 28/11"],
    ["Réponse", "le 03/12 à 12:48"],
  ],
  listTitle: "Ce qu'il a envoyé",
  items: [
    { title: "Électricité, gaz et date de construction :", text: "Électricité : plus de 15 ans · Gaz : aucun" },
    { title: "État des risques (ERP) :", text: "1 fichier" },
    { title: "Constat plomb (CREP) :", text: "dans le même fichier que l'état des risques (ERP)" },
    { title: "Diagnostic électricité :", text: "1 fichier" },
  ],
  lead: "À contrôler dans la fiche : validez chaque élément ou redemandez-le. Les diagnostics envoyés sont lus automatiquement.",
  actionLabel: "Contrôler la réponse",
} satisfies MailNotificationProps;
