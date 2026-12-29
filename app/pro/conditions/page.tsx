import type { Metadata } from "next";
import { LpNav } from "@/components/lp/lp-nav";
import { Footer } from "@/components/footer";

export const metadata: Metadata = {
  title: "Conditions générales de l'Espace Pro",
  description: "Règles du programme de recommandation BailNotarie réservé aux professionnels.",
  robots: { index: false },
};

type Block = string | string[];
const ARTICLES: Array<{ title: string; body: Block[] }> = [
  { title: "Objet", body: [
    "Les présentes conditions fixent les règles de l'Espace Pro, le programme par lequel un professionnel (ci-après « le Professionnel ») recommande BailNotarie à des propriétaires et reçoit une commission lorsque leur bail est signé.",
    "Le programme est proposé par DS Sync, société par actions simplifiée au capital de 1 000 €, immatriculée au RCS de Paris sous le numéro 999 929 623, dont le siège social est situé 58 rue de Monceau, 75008 Paris, qui exploite la plateforme sous le nom commercial BailNotarie (ci-après « BailNotarie »).",
    "Elles sont distinctes des Conditions Générales de Vente, qui s'appliquent aux clients de BailNotarie.",
  ] },
  { title: "Qui peut s'inscrire", body: [
    "Le programme est réservé aux professionnels immatriculés en France et disposant d'un numéro SIRET actif : agences immobilières, gestionnaires, mandataires, courtiers, marchands de biens et activités proches.",
    "La personne qui ouvre le compte certifie qu'elle a le pouvoir d'engager la société et que ses informations sont exactes. BailNotarie peut vérifier l'inscription, demander un justificatif ou refuser un compte.",
  ] },
  { title: "Rôle du Professionnel", body: [
    "Le Professionnel recommande BailNotarie en toute indépendance. Il n'est ni salarié, ni agent commercial, ni mandataire de BailNotarie, et ne peut pas signer ou s'engager en son nom.",
    "Il s'engage à :",
    [
      "envoyer son lien uniquement à des propriétaires, et non à des locataires ;",
      "donner une information exacte sur le service et ses prix ;",
      "ne pas se présenter comme notaire ni comme membre de l'équipe BailNotarie ;",
      "ne pas envoyer de messages en masse ou non souhaités ;",
      "respecter les règles de sa profession, notamment celles qui encadrent les commissions et l'information de ses clients.",
    ],
  ] },
  { title: "Rattachement d'un propriétaire", body: [
    "Un propriétaire est rattaché au Professionnel lorsqu'il ouvre son dossier depuis le lien ou l'invitation de celui-ci, et qu'il n'était pas déjà connu de BailNotarie.",
    "Si plusieurs professionnels recommandent la même personne, seul le premier rattachement compte. BailNotarie peut aussi rattacher un propriétaire à la main lorsque la recommandation est établie.",
  ] },
  { title: "Commissions", body: [
    "Sauf tarif particulier convenu par écrit, le Professionnel reçoit pour chaque bail signé :",
    [
      "15 € pour un bail d'habitation ;",
      "20 € pour un bail d'habitation à partir du 11e bail d'habitation signé ;",
      "25 € pour un bail commercial.",
    ],
    "La commission est acquise lorsque le bail est signé et que les frais de dossier BailNotarie ont été payés. Un bail donne droit à une seule commission. Tous les baux signés par un propriétaire rattaché comptent, sans limite de durée.",
    "Le montant est celui en vigueur le jour de la signature. Il s'entend toutes taxes comprises.",
    "Si la signature est enregistrée par erreur ou annulée, la commission est annulée. Si elle a déjà été versée, elle est déduite des gains suivants.",
  ] },
  { title: "Biens exclus", body: [
    "Aucune commission n'est due pour un bien appartenant :",
    [
      "au Professionnel ou à la personne qui utilise le compte ;",
      "à une société qu'il dirige ou dont il est associé ;",
      "à une personne de son foyer.",
    ],
    "En cas de doute, par exemple un même nom, un même téléphone ou un même dirigeant, BailNotarie peut bloquer la commission le temps de vérifier et demander des explications au Professionnel.",
  ] },
  { title: "Retraits et paiement", body: [
    "Le Professionnel peut demander un retrait dès que son solde disponible atteint 30 €, une demande à la fois. Il joint une facture conforme, établie au nom de DS Sync, du montant demandé.",
    "Au premier retrait, il fournit l'IBAN et le RIB d'un compte ouvert au nom de sa société. Après l'enregistrement du compte, BailNotarie efface le RIB et l'IBAN complet et ne garde que les quatre derniers chiffres et une empreinte technique.",
    "Le virement est fait au plus tard 30 jours après la réception d'une facture conforme. Une demande incomplète ou inexacte peut être refusée, avec le motif. La somme revient alors dans le solde.",
    "Le Professionnel déclare lui-même ses revenus et paie ses impôts et cotisations. BailNotarie déclare à l'administration les sommes versées lorsque la loi l'exige.",
  ] },
  { title: "Transparence envers le propriétaire", body: [
    "Le propriétaire paie le même prix que s'il venait seul. BailNotarie l'informe que le Professionnel l'a recommandé. Le Professionnel ne cache pas cette rémunération et répond clairement si la question lui est posée.",
  ] },
  { title: "Données personnelles", body: [
    "Le Professionnel voit seulement le nom, l'e-mail et l'étape du dossier des propriétaires qu'il a recommandés, ainsi que sa commission. Il n'a accès ni au loyer, ni à l'adresse du bien, ni aux documents.",
    "Avant d'inviter un propriétaire par e-mail, il s'assure que celui-ci est d'accord pour être contacté. Il utilise ces informations uniquement pour suivre ses recommandations.",
    "Chacun peut demander l'accès, la correction ou l'effacement de ses données à contact@bailnotarie.fr. Le détail figure dans la politique de confidentialité.",
  ] },
  { title: "Fraude et suspension", body: [
    "Sont notamment interdits : recommander ses propres biens pour toucher une commission, créer de faux dossiers ou de fausses identités, et ouvrir plusieurs comptes pour contourner les règles.",
    "En cas de soupçon sérieux, BailNotarie peut suspendre le compte et les retraits le temps de vérifier. Le Professionnel est informé du motif et peut s'expliquer.",
    "Si la fraude est établie, les commissions concernées sont annulées, celles déjà versées doivent être remboursées, et le compte est fermé.",
  ] },
  { title: "Durée et fin", body: [
    "Le contrat est conclu sans limite de durée et sans exclusivité. Le Professionnel peut fermer son compte à tout moment. BailNotarie peut mettre fin au programme ou fermer un compte en prévenant 30 jours à l'avance, sauf fraude ou manquement grave.",
    "Les commissions acquises avant la fermeture restent dues, même si le solde est inférieur à 30 €. Les baux signés après la fermeture n'ouvrent plus droit à commission.",
  ] },
  { title: "Modification des conditions", body: [
    "BailNotarie peut modifier ces conditions, y compris le montant des commissions, en prévenant le Professionnel par e-mail au moins 30 jours à l'avance. Les nouveaux montants valent pour les baux signés après cette date. Les gains déjà acquis ne changent pas.",
    "Le Professionnel qui refuse la modification peut fermer son compte.",
  ] },
  { title: "Responsabilité", body: [
    "BailNotarie ne garantit ni un nombre de baux signés, ni un niveau de revenus. La signature du bail dépend du propriétaire, du locataire et du notaire.",
    "Chaque partie répond des dommages qu'elle cause à l'autre par sa faute.",
  ] },
  { title: "Droit applicable et litiges", body: [
    "Ces conditions sont soumises au droit français. En cas de désaccord, les parties cherchent d'abord une solution amiable en écrivant à contact@bailnotarie.fr. À défaut, le litige est porté devant les tribunaux compétents de Paris.",
  ] },
];

export default function ProTermsPage() {
  return (
    <main className="min-h-screen bg-gray-50">
      <section className="bg-white pb-16 pt-nav">
        <LpNav overlay />
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="prose prose-lg max-w-none">
            <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-8">Conditions générales de l&apos;Espace Pro</h1>
            <div className="space-y-10 text-gray-700">
              {ARTICLES.map((article, index) => (
                <section key={article.title}>
                  <h2 className="text-2xl font-semibold text-gray-900 mb-4">{index + 1}. {article.title}</h2>
                  <div className="space-y-4">
                    {article.body.map((block, i) => typeof block === "string" ? <p key={i}>{block}</p> : (
                      <ul key={i} className="list-disc pl-6 space-y-2">{block.map((line) => <li key={line}>{line}</li>)}</ul>
                    ))}
                  </div>
                </section>
              ))}
              <section className="pt-8 border-t border-gray-200"><p className="text-sm text-gray-500">Dernière mise à jour : décembre 2026</p></section>
            </div>
          </div>
        </div>
      </section>
      <Footer />
    </main>
  );
}
