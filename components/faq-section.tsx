"use client";

import { FAQ } from "@/components/ui/faq-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Phone, HelpCircle } from "lucide-react";

export function FAQSection() {
  const categories = {
    "a-propos": "À propos de BailNotarie",
    "bail-notarie": "Le bail notarié",
    "couts": "Coûts et tarification",
    "securite": "Sécurité et garanties",
    "pratique": "Questions pratiques"
  };

  const faqData = {
    "a-propos": [
      {
        question: "Qui êtes-vous exactement ?",
        answer: "BailNotarie est une société spécialisée dans l'accompagnement et la facilitation des démarches de bail notarié. Nous ne sommes pas des notaires, mais nous travaillons en partenariat avec un réseau de plus de 150 notaires certifiés à travers la France. Notre rôle est de simplifier et d'accélérer le processus en préparant votre dossier et en coordonnant avec le notaire."
      },
      {
        question: "Quelle est votre valeur ajoutée ?",
        answer: "Nous vous évitons les démarches complexes et chronophages. Au lieu de chercher un notaire, préparer seul votre dossier et gérer les allers-retours, nous nous occupons de tout : constitution du dossier, vérification des pièces, coordination avec le notaire, et suivi jusqu'à la signature. Nous transformons un processus qui peut prendre des semaines en quelques jours."
      },
      {
        question: "Depuis quand existez-vous ?",
        answer: "BailNotarie accompagne les propriétaires depuis 2024. Nous avons déjà traité plus de 200 dossiers de baux notariés avec un taux de satisfaction de 98%. Notre expertise nous permet de connaître parfaitement les exigences de chaque notaire et d'optimiser les délais."
      }
    ],
    "bail-notarie": [
      {
        question: "Qu'est-ce qu'un bail notarié et en quoi diffère-t-il d'un bail classique ?",
        answer: "Un bail notarié est un contrat de location authentifié par un notaire. Contrairement au bail sous seing privé classique, il devient un acte authentique doté d'une force exécutoire immédiate. Cela signifie qu'en cas d'impayés, vous pouvez directement procéder à une saisie sans passer par un tribunal, réduisant le délai à 2-3 mois contre 12-18 mois pour un bail classique. En plus de cette rapidité, il offre une sécurité juridique maximale car il est validé par un professionnel du droit."
      },
      {
        question: "Le bail notarié est-il légal ?",
        answer: "Absolument ! Le bail notarié est parfaitement légal et reconnu par la loi française. L'article 1369 du Code civil précise que l'acte authentique fait foi de la convention qu'il renferme. C'est même la forme la plus sécurisée juridiquement pour un contrat de location."
      },
      {
        question: "Tous les types de location peuvent-ils être notariés ?",
        answer: "Oui, tous les types de baux peuvent être notariés : bail d'habitation, bail commercial, bail rural, colocation, location meublée ou vide. Le bail notarié s'adapte à toutes les situations locatives et respecte toutes les réglementations spécifiques (loi Alur, etc.)."
      },
      {
        question: "Faut-il une procuration pour signer un bail notarié à distance ?",
        answer: "Oui. Lorsque la signature du bail notarié se fait entièrement à distance, une procuration authentique est nécessaire afin de permettre au notaire de signer l’acte au nom de la partie concernée.Cette procuration est établie et sécurisée par le notaire, généralement par visioconférence. Les procurations sont comprises dans le prix du bail notarié, quel que soit le nombre de personnes."
      }
    ],
    "couts": [
      {
        question: "Combien coûte un bail notarié avec BailNotarie ?",
        answer: "Deux types de frais s’appliquent : (1) Les frais de dossier BailNotarie : 39,90€ TTC forfaitaires, pour la constitution, la vérification documentaire et la transmission de votre dossier à l’étude notariale. Ces frais sont remboursés intégralement si le dossier n’aboutit pas pour une raison indépendante de votre volonté. (2) Les frais notariés : la moitié du loyer mensuel hors charges, plus 300 € de frais de formalités et de vérification notariale, procurations comprises. Le prix est le même quel que soit le nombre de personnes, pour un bail sans garant. Ils sont facturés directement par le notaire. Ces frais sont indépendants de BailNotarie."
      },
      {
        question: "Y a-t-il des frais cachés ?",
        answer: "Non. Notre tarification est totalement transparente : 39,90€ TTC de frais de dossier pour la constitution, vérification et transmission du dossier par la plateforme BailNotarie. À cela s'ajoutent les frais notariés (la moitié du loyer mensuel hors charges + 300 €, tout compris, pour un bail sans garant), directement facturés par l'étude notariale. Aucune surprise."
      },
      {
        question: "Le coût est-il déductible fiscalement ?",
        answer: "Pour les propriétaires bailleurs, les frais de bail notarié peuvent être déductibles des revenus fonciers en tant que frais de gestion. Nous vous conseillons de consulter votre comptable ou conseiller fiscal pour votre situation spécifique."
      }
    ],
    "securite": [

      {
        question: "Que se passe-t-il en cas de litige avec le locataire ?",
        answer: "Le bail notarié vous donne un avantage considérable : la force exécutoire immédiate. En cas d'impayés, vous pouvez directement faire appel à un huissier pour une saisie, sans passer par le tribunal. Cela réduit considérablement les délais et les coûts de recouvrement."
      },
      {
        question: "Le bail notarié protège-t-il mieux qu'une assurance loyers impayés ?",
        answer: "Le bail notarié et l'assurance loyers impayés sont complémentaires. Le bail notarié vous permet d'agir plus rapidement en cas de problème, tandis que l'assurance vous indemnise."
      }
    ],
    "pratique": [
      {
        question: "Quels documents dois-je fournir ?",
        answer: "Pour le propriétaire : pièce d'identité, titre de propriété, diagnostics obligatoires et, selon la situation, règlement de copropriété, contrat de mariage ou convention de PACS. Pour le locataire : pièce d'identité et, selon la situation, contrat de mariage ou convention de PACS. Pour une société : Kbis et statuts. Pour le garant (si applicable) : pièce d'identité. Nous vous fournissons une liste détaillée selon votre situation."
      },
      {
        question: "Puis-je modifier le bail après signature ?",
        answer: "Comme tout acte notarié, les modifications nécessitent un avenant notarié. Cependant, nous préparons soigneusement le bail initial pour éviter les modifications ultérieures. Nous incluons toutes les clauses nécessaires dès la première version."
      },
      {
        question: "Le bail notarié est-il valable dans toute la France ?",
        answer: "Oui, le bail notarié a une valeur juridique dans toute la France. Notre réseau de notaires partenaires couvre l'ensemble du territoire, nous pouvons donc traiter votre dossier quelle que soit la localisation du bien."
      },
      {
        question: "Que faire si le locataire refuse de signer chez le notaire ?",
        answer: "Si le locataire refuse la signature notariée, vous pouvez maintenir cette exigence (c'est votre droit) ou accepter un bail classique. Beaucoup de locataires acceptent finalement car cela témoigne du sérieux de la location. Nous pouvons vous aider à expliquer les avantages au locataire."
      }
    ]
  };

  return (
    <section id="faq" className="py-20 bg-gradient-to-br from-gray-50 to-blue-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <FAQ 
          title="Tout savoir sur le bail notarié"
          subtitle="Questions fréquentes"
          categories={categories}
          faqData={faqData}
          className="bg-transparent"
        />
      
      </div>
    </section>
  );
}