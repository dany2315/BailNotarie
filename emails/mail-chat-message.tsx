import * as React from "react";
import { EmailLayout, Title, Lead, Quote, Actions, Hint, absoluteUrl } from "./_shared/layout";

interface MailChatMessageProps {
  recipientName?: string | null;
  senderName: string;
  senderRole: "notaire" | "client";
  messagePreview: string;
  /** Fichiers joints au message. */
  fileNames?: string[];
  bailAddress?: string | null;
  chatUrl: string;
}

/** Objet et titre : « vous a écrit », ou « vous a envoyé un fichier » quand il n'y a pas de texte. */
export function chatMessageTitle(sender: string, message: string, fileNames: string[] = []): string {
  if (message.trim() || fileNames.length === 0) return `${sender} vous a écrit`;
  return `${sender} vous a envoyé ${fileNames.length > 1 ? `${fileNames.length} fichiers` : "un fichier"}`;
}

/** Nouveau message dans la conversation du bail, quand le destinataire n'est pas connecté. */
export default function MailChatMessage({ recipientName, senderName, senderRole, messagePreview, fileNames = [], bailAddress, chatUrl }: MailChatMessageProps) {
  const sender = typeof senderName === "string" && senderName.trim() ? senderName.trim() : senderRole === "notaire" ? "Votre notaire" : "Votre client";
  const text = typeof messagePreview === "string" ? messagePreview.trim() : "";
  const joined = fileNames.length > 0 ? `${fileNames.length > 1 ? "Fichiers joints" : "Fichier joint"} : ${fileNames.join(", ")}` : null;
  const excerpt = text.length > 400 ? `${text.slice(0, 400)}…` : text || joined || "Nouveau message reçu.";
  const toNotaire = senderRole === "client";
  return (
    <EmailLayout
      preview={`« ${excerpt.slice(0, 110)}${excerpt.length > 110 ? "…" : ""} »`}
      reference={bailAddress ? ["Conversation du bail", bailAddress] : ["Conversation du bail"]}
      footerNote="Vous recevez cet e-mail car un message a été posté dans la conversation du bail alors que vous n'étiez pas connecté."
    >
      <Title>{chatMessageTitle(sender, text, fileNames)}</Title>
      {recipientName && <Lead>{toNotaire ? `${recipientName},` : `Bonjour ${recipientName},`}</Lead>}
      <Quote author={sender}>
        {excerpt}
        {text && joined && (
          <>
            <br />
            <br />
            {joined}
          </>
        )}
      </Quote>
      <Actions primary={{ label: !text && joined ? "Voir dans la discussion" : `Répondre à ${sender}`, href: absoluteUrl(chatUrl) }} />
      <Hint>
        {toNotaire
          ? "La réponse arrive directement dans la conversation du dossier."
          : "Votre réponse arrive directement dans la conversation du bail, que le notaire suit."}
      </Hint>
    </EmailLayout>
  );
}

MailChatMessage.PreviewProps = {
  recipientName: "Thomas",
  senderName: "Maître Claire Durand",
  senderRole: "notaire",
  messagePreview:
    "Bonjour Monsieur Bernard, je vous propose une signature le jeudi 4 décembre à 10 h à l'étude. Pouvez-vous me confirmer que cette date vous convient, ainsi qu'à votre locataire ?",
  bailAddress: "12 rue des Lilas, 75011 Paris",
  chatUrl: "https://www.bailnotarie.fr/client/proprietaire/baux/exemple",
} satisfies MailChatMessageProps;
