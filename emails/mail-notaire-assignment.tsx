import * as React from "react";
import { EmailLayout, Title, Lead, KeyValues, Quote, Actions, Sign } from "./_shared/layout";

interface MailNotaireAssignmentProps {
  userName?: string | null;
  clientName: string;
  /** Adresse du bien (avec la surface si elle est connue). */
  propertyAddress?: string;
  /** « Location vide, 3 ans »… */
  bailTypeLabel?: string | null;
  ownerName?: string | null;
  /** Vide si aucun locataire n'est encore sur le dossier. */
  tenantName?: string | null;
  /** « 1 100 € + 95 € de charges ». */
  rentText?: string | null;
  /** Le bien et chaque partie ont été validés par l'équipe. */
  documentsVerified?: boolean;
  /** « 1er décembre 2026 ». */
  effectiveDate?: string | null;
  /** Actes de naissance : commune raccordée à COMEDEC ou non, acte fourni ou pas. */
  birthCertificates?: Array<{ name: string; text: string }>;
  notes?: string | null;
  interfaceUrl: string;
}

/** Un dossier est confié au notaire. */
export default function MailNotaireAssignment({
  clientName,
  propertyAddress,
  bailTypeLabel,
  ownerName,
  tenantName,
  rentText,
  documentsVerified,
  effectiveDate,
  birthCertificates = [],
  notes,
  interfaceUrl,
}: MailNotaireAssignmentProps) {
  const owner = (ownerName || clientName || "").trim();
  const rows: Array<[string, React.ReactNode]> = [];
  if (bailTypeLabel) rows.push(["Type", bailTypeLabel]);
  if (propertyAddress) rows.push(["Bien", propertyAddress]);
  rows.push(["Bailleur", owner]);
  rows.push(["Locataire", tenantName || "Pas encore indiqué"]);
  if (rentText) rows.push(["Loyer", rentText]);
  if (documentsVerified !== undefined) {
    rows.push([
      "Pièces",
      <span key="p" style={{ color: documentsVerified ? "#15803d" : "#b45309", fontWeight: "bold" }}>
        {documentsVerified ? "Toutes vérifiées par l'équipe" : "Vérification en cours par l'équipe"}
      </span>,
    ]);
  }
  if (effectiveDate) rows.push(["Entrée prévue", effectiveDate]);
  for (const item of birthCertificates) rows.push([`Acte de naissance, ${item.name}`, item.text]);

  const parties = [owner, (tenantName || "").trim()].filter(Boolean).join(" / ");
  const preview = [
    parties || clientName,
    documentsVerified ? "dossier complet, validé par l'équipe" : null,
    effectiveDate ? `entrée prévue le ${effectiveDate}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <EmailLayout preview={`${preview}.`} reference={["Espace notaire", "Nouveau dossier"]}>
      {/* Dossier validé par l'équipe : le notaire le sait dès le titre, comme dans l'e-mail « Le dossier est complet ». */}
      <Title>{documentsVerified ? "Un dossier complet vous est confié" : "Un nouveau dossier vous est confié"}</Title>
      <Lead>
        {documentsVerified
          ? "Maître, ce dossier est complet et validé par notre équipe : toutes les pièces et les informations sont réunies. Vous pouvez préparer le bail."
          : "Maître, voici le résumé du dossier que nous venons de vous transmettre :"}
      </Lead>
      <KeyValues rows={rows} />
      {notes && notes.trim() && <Quote author="Un mot de l'équipe">{notes.trim()}</Quote>}
      <Actions primary={{ label: "Ouvrir le dossier", href: interfaceUrl }} />
      <Sign closing="Bien cordialement," />
    </EmailLayout>
  );
}

MailNotaireAssignment.PreviewProps = {
  userName: "Claire Durand",
  clientName: "Thomas Bernard",
  propertyAddress: "12 rue des Lilas, 75011 Paris · 43 m²",
  bailTypeLabel: "Location vide, 3 ans",
  ownerName: "Thomas Bernard",
  tenantName: "Léa Martin",
  rentText: "1 100 € + 95 € de charges",
  documentsVerified: true,
  effectiveDate: "1er décembre 2026",
  birthCertificates: [
    { name: "Thomas Bernard", text: "Commune raccordée à COMEDEC : le notaire obtient l'acte directement" },
    { name: "Léa Martin", text: "Commune non raccordée à COMEDEC : acte pas encore fourni" },
  ],
  notes: "Le locataire souhaite signer en fin de semaine.",
  interfaceUrl: "https://www.bailnotarie.fr/notaire/dossiers",
} satisfies MailNotaireAssignmentProps;
