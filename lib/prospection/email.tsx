import * as React from "react";
import { Hr, Link, Text } from "@react-email/components";
import { Actions, EmailLayout, Lead, Sign } from "@/emails/_shared/layout";

/* L'e-mail de prospection, avec la mise en page des e-mails existants.
   Le texte saisi passe par React : il est toujours échappé, jamais lu comme du HTML. */

const URL_IN_TEXT = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/g;
const ONLY_URL = /^https?:\/\/\S+$/;

export function ProspectEmail({ body, name, role, origin, unsubscribe }: { body: string; name: string; role: string; origin: string; unsubscribe: string }) {
  const blocks = body.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const first = blocks.find((b) => !/^bonjour/i.test(b) && !ONLY_URL.test(b)) ?? "";
  return (
    <EmailLayout preview={first.slice(0, 140)} reference={["Espace Pro"]} footerNote="58 rue de Monceau, 75008 Paris">
      {blocks.map((block, i) =>
        ONLY_URL.test(block) ? (
          <div key={i} style={{ margin: "0 0 18px" }}><Actions primary={{ label: "Créer mon compte pro", href: block }} /></div>
        ) : (
          <Lead key={i}>{block.split(URL_IN_TEXT).map((part, k) => (k % 2 ? <Link key={k} href={part} style={{ color: "#1d4ed8", wordBreak: "break-all" }}>{part}</Link> : part))}</Lead>
        ),
      )}
      <Sign closing="Bonne journée," team={name} help={role} />
      <Hr style={{ borderColor: "#e2e8f0", margin: "24px 0 14px" }} />
      <Text style={{ margin: 0, fontSize: "12.5px", lineHeight: "19px", color: "#64748b" }}>
        {name}, de BailNotarie, vous a écrit cet e-mail. {origin} Vous ne voulez plus recevoir nos messages ?{" "}
        <Link href={unsubscribe} style={{ color: "#334155", textDecoration: "underline" }}>Me désinscrire</Link>
      </Text>
    </EmailLayout>
  );
}

/** Copie d'une réponse, envoyée dans la boîte habituelle de l'équipe. On répond depuis le site : tout reste au même endroit. */
export function ReplyCopyEmail({ name, company, text, files, href }: { name: string; company: string; text: string; files: string[]; href: string }) {
  return (
    <EmailLayout preview={text.slice(0, 140)} reference={["Prospection"]} footerNote="58 rue de Monceau, 75008 Paris">
      <Lead>{name === company ? name : `${name}, ${company},`} vous a répondu :</Lead>
      <Text style={{ margin: "0 0 18px", padding: "14px 16px", borderRadius: "12px", backgroundColor: "#f1f5f9", color: "#0f172a", fontSize: "15px", lineHeight: "23px", whiteSpace: "pre-line" }}>{text || "Pièce jointe sans message."}</Text>
      {files.length > 0 && <Lead>{files.length > 1 ? "Pièces jointes" : "Pièce jointe"} : {files.join(", ")}</Lead>}
      <Actions primary={{ label: "Répondre", href }} />
    </EmailLayout>
  );
}
