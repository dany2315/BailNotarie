import * as React from "react";
import { Actions, CodeBox, EmailLayout, Hint, InfoCard, KeyValues, Lead, NumberedList, Quote, Sign, Title, Trust } from "@/emails/_shared/layout";
import { plural } from "./format";

/* E-mails de l'Espace Pro. Chaque fonction donne l'objet et le contenu ; l'envoi est dans deliver.ts. */

type Mail = { subject: string; react: React.ReactElement };
export type ProMail = { firstName: string; company: string; space: string };

const NOTE = "Vous recevez cet e-mail car vous avez un compte Espace Pro. Vous choisissez vos e-mails dans votre profil.";
const Pro = ({ company, preview, children }: { company: string; preview: string; children: React.ReactNode }) => (
  <EmailLayout preview={preview} reference={["Espace Pro", company]} footerNote={NOTE}>{children}</EmailLayout>
);
/** « de Claire », « d'Anne » */
const de = (name: string) => (/^[aeiouyhàâéèêëîïôöùûü]/i.test(name) ? `d'${name}` : `de ${name}`);

export function invitationMail({ name, company, contact, link }: { name: string; company: string; contact: string; link: string }): Mail {
  return {
    subject: `${company} vous propose un bail notarié`,
    react: (
      <EmailLayout
        preview="Tout se fait en ligne, et la signature a lieu en visioconférence avec le notaire."
        reference={["De la part de", company]}
        footerNote={`${company} vous recommande BailNotarie et nous a donné votre adresse pour vous envoyer cette invitation. Vous payez le prix habituel. Pas intéressé ? Ignorez cet e-mail, nous ne vous relancerons pas.`}
      >
        <Title>{name ? `${name}, louez` : "Louez"} avec un bail notarié</Title>
        <Lead>{contact}, {company}, vous recommande BailNotarie pour préparer le bail de votre bien.</Lead>
        <NumberedList
          items={[
            { title: "Vous ouvrez votre dossier.", text: "Vos informations, celles du bien et du locataire." },
            { title: "Nous vérifions tout.", text: "Puis nous le confions au notaire." },
            { title: "Vous signez à distance.", text: "En visioconférence, avec votre locataire." },
          ]}
        />
        <Actions primary={{ label: "Ouvrir mon dossier", href: link }} />
        <Hint>Vous pouvez vous arrêter à tout moment : vos réponses sont conservées.</Hint>
        <Trust title="Pourquoi un bail notarié ?">En cas d'impayé, il permet d'agir sans attendre un jugement.</Trust>
        <Sign help={`Une question ? Répondez à cet e-mail, ${contact} vous répond.`} />
      </EmailLayout>
    ),
  };
}

export function codeMail(code: string): Mail {
  return {
    subject: `${code} – votre code Espace Pro BailNotarie`,
    react: (
      <EmailLayout preview={`${code} est votre code Espace Pro. Il est valable 10 minutes.`} reference={["Connexion", "Espace Pro"]}>
        <Title>Votre code Espace Pro</Title>
        <Lead>Bonjour, saisissez ce code pour continuer :</Lead>
        <CodeBox code={code} note="Valable 10 minutes" />
        <Lead small>Vous n'avez rien demandé ? Ignorez cet e-mail. Ne donnez jamais ce code, même à notre équipe.</Lead>
      </EmailLayout>
    ),
  };
}

export function welcomeMail(pro: ProMail, link: string, rates: { housing: string; tier: string; commercial: string }): Mail {
  return {
    subject: "Votre Espace Pro est ouvert",
    react: (
      <Pro company={pro.company} preview="Votre lien est prêt. Envoyez-le à un premier propriétaire.">
        <Title>{pro.firstName}, votre Espace Pro est ouvert</Title>
        <Lead>Voici votre lien, à envoyer au propriétaire du bien :</Lead>
        <InfoCard label={link}>WhatsApp, e-mail, QR code ou affichette : tout est prêt dans votre espace.</InfoCard>
        <KeyValues rows={[["Habitation", `${rates.housing} par bail signé, puis ${rates.tier} dès le 11e`], ["Commercial", `${rates.commercial} par bail signé`], ["Retrait", "À partir de 30\u00a0€, avec une facture"]]} />
        <Actions primary={{ label: "Envoyer mon lien", href: pro.space }} />
        <Hint>Vos propres biens, ceux de vos sociétés et de votre foyer ne donnent pas droit à une commission.</Hint>
        <Sign help="Une question ? Répondez simplement à cet e-mail." />
      </Pro>
    ),
  };
}

export function registeredMail(pro: ProMail, owner: string): Mail {
  return {
    subject: `${owner} a ouvert son compte avec votre lien`,
    react: (
      <Pro company={pro.company} preview="Vous n'avez rien à faire. Nous vous écrivons quand le bail est signé.">
        <Title>{owner} a ouvert son compte avec votre lien</Title>
        <Lead>Vous n'avez rien à faire : nous l'accompagnons, et nous vous écrivons quand le bail est signé.</Lead>
        <Actions primary={{ label: "Suivre son dossier", href: `${pro.space}/proprietaires` }} />
        <Sign />
      </Pro>
    ),
  };
}

export function signedMail(pro: ProMail, d: { owner: string; amount: string; balance: string; signedHousing: number; housing: string; tier: string }): Mail {
  return {
    subject: `Bail signé : vous gagnez ${d.amount}`,
    react: (
      <Pro company={pro.company} preview={`Le bail ${de(d.owner)} est signé. Votre gain est dans votre solde.`}>
        <Title>Le bail {de(d.owner)} est signé, vous gagnez {d.amount}</Title>
        <Lead>Merci {pro.firstName}. C'est déjà dans votre solde.</Lead>
        <KeyValues rows={[["Ce bail", <b key="g" style={{ color: "#15803d" }}>+{d.amount}</b>], ["Votre solde", <b key="s">{d.balance}</b>]]} />
        <Actions primary={{ label: "Voir mon solde", href: pro.space }} />
        {d.signedHousing > 0 && (
          <Hint>
            {d.signedHousing < 10
              ? `${plural(d.signedHousing, "bail d'habitation signé", "baux d'habitation signés")} : dès le 11e, vous gagnez ${d.tier} au lieu de ${d.housing}.`
              : `Vous gagnez maintenant ${d.tier} par bail d'habitation.`}
          </Hint>
        )}
        <Sign />
      </Pro>
    ),
  };
}

export function stalledMail(pro: ProMail, owner: string, message: string, href: string): Mail {
  return {
    subject: `Le dossier ${de(owner)} attend depuis 15 jours`,
    react: (
      <Pro company={pro.company} preview="Un message de votre part peut suffire. Il est déjà écrit.">
        <Title>Le dossier {de(owner)} attend depuis 15 jours</Title>
        <Lead>Il est commencé, mais pas fini. Un mot de votre part peut suffire. Le message est prêt :</Lead>
        <Quote>{message}</Quote>
        <Actions primary={{ label: "Envoyer sur WhatsApp", href }} />
        <Hint>Nous ne vous écrirons pas une deuxième fois pour ce dossier.</Hint>
        <Sign />
      </Pro>
    ),
  };
}

export function paidMail(pro: ProMail, d: { amount: string; account: string; date: string; invoice: string }): Mail {
  return {
    subject: `Votre virement de ${d.amount} est parti`,
    react: (
      <Pro company={pro.company} preview="Il arrive sur votre compte d'ici quelques jours.">
        <Title>Votre virement de {d.amount} est parti</Title>
        <KeyValues rows={[["Montant", d.amount], ["Compte", `•••• ${d.account}`], ["Envoyé le", d.date], ["Facture", d.invoice]]} />
        <Lead>Selon votre banque, il peut mettre quelques jours à apparaître.</Lead>
        <Actions primary={{ label: "Voir mes retraits", href: `${pro.space}/retraits` }} />
        <Sign help="Rien reçu ? Répondez à cet e-mail." />
      </Pro>
    ),
  };
}

export function refusedMail(pro: ProMail, amount: string, reason: string): Mail {
  return {
    subject: `Votre retrait de ${amount} est à corriger`,
    react: (
      <Pro company={pro.company} preview="Regardez ce qui ne va pas, puis refaites la demande.">
        <Title>Votre retrait de {amount} est à corriger</Title>
        <InfoCard label="Ce qui ne va pas">{reason}</InfoCard>
        <Lead>L'argent est revenu dans votre solde. Corrigez, puis refaites la demande.</Lead>
        <Actions primary={{ label: "Refaire ma demande", href: `${pro.space}/retraits` }} />
        <Sign help="Un doute ? Répondez à cet e-mail." />
      </Pro>
    ),
  };
}

export function monthlyMail(pro: ProMail, d: { month: string; count: number; total: string; balance: string; coming: string | null }): Mail {
  const Month = d.month[0].toUpperCase() + d.month.slice(1);
  return {
    subject: `${Month} : ${plural(d.count, "bail signé", "baux signés")}, ${d.total} gagnés`,
    react: (
      <Pro company={pro.company} preview="Votre mois en trois chiffres.">
        <Title>En {d.month}, vous avez gagné {d.total}</Title>
        <KeyValues rows={[["Baux signés", String(d.count)], ["Votre solde", d.balance], ...(d.coming ? ([["À venir", d.coming]] as Array<[string, string]>) : [])]} />
        <Actions primary={{ label: "Ouvrir mon espace", href: pro.space }} />
        <Sign />
      </Pro>
    ),
  };
}
