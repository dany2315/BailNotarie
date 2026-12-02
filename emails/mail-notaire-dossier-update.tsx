import * as React from "react";
import { EmailLayout, Title, Lead, InfoCard, KeyValues, Quote, Actions, Sign } from "./_shared/layout";
import type { NotaireUpdateContent } from "@/lib/notaire/dossier-update-content";

interface MailNotaireDossierUpdateProps {
  content: NotaireUpdateContent;
  /** Un mot de l'équipe, facultatif. */
  note?: string | null;
}

/** Le dossier d'un notaire déjà assigné est complet (ou a avancé) : tout le dossier, prêt à lire. */
export default function MailNotaireDossierUpdate({ content, note }: MailNotaireDossierUpdateProps) {
  return (
    <EmailLayout preview={content.preview} reference={["Dossier", content.address]}>
      <Title>{content.title}</Title>
      <Lead>{content.lead}</Lead>
      <InfoCard label={content.complete ? "Dossier complet" : "Dossier en cours"}>{content.status.join(" · ")}</InfoCard>
      {note && note.trim() && <Quote author="Un mot de l'équipe">{note.trim()}</Quote>}
      {content.groups.map((group) => (
        <React.Fragment key={group.title}>
          <Lead strong>{group.title}</Lead>
          {group.sections.map((section, index) => (
            <React.Fragment key={`${group.title}-${index}`}>
              {group.sections.length > 1 && (
                <Lead small strong>
                  {section.title}
                  {section.hint ? ` · ${section.hint}` : ""}
                </Lead>
              )}
              {section.rows.length > 0 && <KeyValues rows={section.rows.map((row) => [row.label, row.value])} />}
            </React.Fragment>
          ))}
        </React.Fragment>
      ))}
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
    lead: "Maître, toutes les pièces et les informations du dossier sont réunies. Vous pouvez préparer le bail. Voici le dossier en entier :",
    status: ["14 pièces déposées", "3 à valider de votre côté"],
    groups: [
      {
        title: "Le bail",
        sections: [
          {
            title: "Conditions du bail",
            rows: [
              { label: "Type de bail", value: "Location vide, 3 ans" },
              { label: "Prise d'effet", value: "01/01/2027" },
              { label: "Loyer mensuel hors charges", value: "1 100 €" },
            ],
          },
        ],
      },
      {
        title: "Propriétaire · Thomas Bernard",
        sections: [
          {
            title: "Thomas Bernard",
            rows: [
              { label: "Date de naissance", value: "12/03/1980" },
              { label: "E-mail", value: "thomas@example.com" },
            ],
          },
        ],
      },
    ],
    dossierUrl: "https://www.bailnotarie.fr/notaire/dossiers",
  },
} satisfies MailNotaireDossierUpdateProps;
