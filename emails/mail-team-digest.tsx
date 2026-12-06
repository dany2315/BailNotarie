import * as React from "react";
import { Section, Text, Link } from "@react-email/components";
import { EmailLayout, Title, Lead, Actions } from "./_shared/layout";

export interface TeamDigestItem {
  title: string;
  body?: string;
  urgent?: boolean;
  href: string;
  actionLabel?: string | null;
  claimedBy?: string | null;
}

interface MailTeamDigestProps {
  firstName?: string | null;
  dateLabel: string;
  total: number;
  urgent: number;
  items: TeamDigestItem[];
  interfaceUrl: string;
  settingsUrl: string;
}

export function teamDigestSubject(total: number, urgent: number) {
  const things = `${total} chose${total > 1 ? "s" : ""} à faire`;
  return urgent > 0 ? `Votre journée : ${things}, dont ${urgent} urgente${urgent > 1 ? "s" : ""}` : `Votre journée : ${things}`;
}

/** Récap du matin de l'équipe : le seul e-mail qui reste, envoyé seulement s'il y a quelque chose à faire. */
export default function MailTeamDigest({ firstName, dateLabel, total, urgent, items, interfaceUrl, settingsUrl }: MailTeamDigestProps) {
  const rest = total - items.length;
  return (
    <EmailLayout
      preview={teamDigestSubject(total, urgent)}
      reference={["Récap du matin", dateLabel]}
      footerNote="Récap envoyé à 9 h, du lundi au vendredi, aux membres de l'équipe, seulement s'il reste des choses à faire."
    >
      <Title>{firstName ? `Bonjour ${firstName}, voici votre journée` : "Voici votre journée"}</Title>
      <Lead>
        {total === 1 ? "Une chose attend l'équipe" : `${total} choses attendent l'équipe`}
        {urgent > 0 ? `, dont ${urgent === 1 ? "une urgente" : `${urgent} urgentes`}` : ""}.
      </Lead>

      <Section style={{ margin: "8px 0 0" }}>
        {items.map((item, index) => (
          <Section
            key={index}
            style={{
              borderLeft: `4px solid ${item.urgent ? "#dc2626" : "#f59e0b"}`,
              backgroundColor: item.urgent ? "#fef2f2" : "#fffbeb",
              borderRadius: "8px",
              padding: "12px 14px",
              margin: "0 0 10px",
            }}
          >
            <Text style={{ margin: 0, fontSize: "15px", fontWeight: "bold", color: "#0f172a", lineHeight: "21px" }}>
              {item.urgent ? "Urgent · " : ""}
              {item.title}
            </Text>
            {item.body && <Text style={{ margin: "2px 0 0", fontSize: "14px", color: "#475569", lineHeight: "20px" }}>{item.body}</Text>}
            {item.claimedBy && <Text style={{ margin: "4px 0 0", fontSize: "13px", color: "#0369a1" }}>{item.claimedBy} s'en occupe</Text>}
            <Text style={{ margin: "6px 0 0", fontSize: "14px" }}>
              <Link href={item.href} style={{ color: "#1d4ed8", fontWeight: "bold", textDecoration: "none" }}>
                {item.actionLabel || "Ouvrir"} →
              </Link>
            </Text>
          </Section>
        ))}
      </Section>
      {rest > 0 && <Lead small>Et {rest === 1 ? "une autre chose" : `${rest} autres choses`} dans la cloche de BailNotarie.</Lead>}

      <Actions primary={{ label: "Ouvrir BailNotarie", href: interfaceUrl }} />
      <Lead small>
        Pour ne plus recevoir ce récap : <Link href={settingsUrl}>réglages des alertes</Link>.
      </Lead>
    </EmailLayout>
  );
}

MailTeamDigest.PreviewProps = {
  firstName: "Laetitia",
  dateLabel: "lundi 7 décembre",
  total: 5,
  urgent: 1,
  interfaceUrl: "https://www.bailnotarie.fr/interface",
  settingsUrl: "https://www.bailnotarie.fr/interface/notifications",
  items: [
    { title: "Paiement refusé", body: "Thomas Bernard · 12 rue des Lilas, 75011 Paris", urgent: true, href: "#", actionLabel: "Appeler le client" },
    { title: "Dossier complet : à vérifier", body: "Propriétaire et locataire ont tout envoyé pour le 8 avenue Foch, 69006 Lyon.", href: "#", actionLabel: "Vérifier le dossier" },
    { title: "Formulaire jamais ouvert", body: "Marie Dubois n'a pas ouvert le lien envoyé il y a 4 jours.", href: "#", actionLabel: "Vérifier l'adresse e-mail", claimedBy: "Sarah" },
  ],
} satisfies MailTeamDigestProps;
