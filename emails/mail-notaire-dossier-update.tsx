import * as React from "react";
import { EmailLayout, Title, Lead, KeyValues, Quote, Actions, Sign } from "./_shared/layout";
import type { NotaireUpdateContent } from "@/lib/notaire/dossier-update-content";

interface MailNotaireDossierUpdateProps {
  content: NotaireUpdateContent;
  /** Un mot de l'équipe, facultatif. */
  note?: string | null;
}

/** Le dossier d'un notaire déjà assigné est complet (ou a avancé) : court, juste de quoi reconnaître le dossier. */
export default function MailNotaireDossierUpdate({ content, note }: MailNotaireDossierUpdateProps) {
  return (
    <EmailLayout preview={content.preview} reference={["Dossier", content.address]}>
      <Title>{content.title}</Title>
      <Lead>{content.lead}</Lead>
      <KeyValues rows={content.refs.map((ref) => [ref.label, ref.value])} />
      {note && note.trim() && <Quote author="Un mot de l'équipe">{note.trim()}</Quote>}
      <Actions primary={{ label: "Ouvrir le dossier", href: content.dossierUrl }} />
      <Sign closing="Bien cordialement," />
    </EmailLayout>
  );
}

MailNotaireDossierUpdate.PreviewProps = {
  note: "Le locataire souhaite signer en fin de semaine.",
  content: {
    subject: "Dossier complet : 12 rue des Lilas, 75011 Paris",
    preview: "Toutes les pièces et les informations sont réunies.",
    address: "12 rue des Lilas, 75011 Paris",
    complete: true,
    title: "Le dossier est complet",
    lead: "Maître, toutes les pièces et les informations du dossier sont réunies. Vous pouvez préparer le bail.",
    refs: [
      { label: "Bien", value: "12 rue des Lilas, 75011 Paris" },
      { label: "Propriétaire", value: "Thomas Bernard" },
      { label: "Locataire", value: "Léa Martin" },
    ],
    dossierUrl: "https://www.bailnotarie.fr/notaire/dossiers",
  },
} satisfies MailNotaireDossierUpdateProps;
