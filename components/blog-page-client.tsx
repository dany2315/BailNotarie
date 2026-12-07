"use client";

import { useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ArrowUp, ArrowUpDown, ArrowUpRight, Calendar, CheckCircle2, ChevronRight, Clock, FileText, PhoneCall, RefreshCw, User } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ShareButtonSimple } from '@/components/share-button-simple';
import { CommentButton } from '@/components/comment-button';
import { CommentsSection, CommentsSectionRef } from '@/components/comments-section';
import { formatDate, calculateReadTime } from '@/lib/blog-utils';
import { getRelatedLinksWithMedia } from '@/lib/blog-links';
import { blogData } from '@/lib/blog-data';
import { ArticleImage } from '@/components/blog/article-image';
import { RelatedThumbnail } from '@/components/blog/related-thumbnail';
import { Blog1Content, Blog2Content, Blog3Content, Blog4Content, Blog5Content, Blog6Content, Blog7Content, Blog8Content, Blog9Content, Blog10Content, Blog11Content, Blog12Content, Blog13Content, Blog14Content, Blog15Content, Blog16Content, Blog17Content, Blog18Content, Blog19Content, Blog20Content, Blog21Content, Blog22Content, Blog23Content, Blog24Content } from '@/components/blog-content';

type TocItem = {
  id: string;
  label: string;
};

type ArticleExperience = {
  quickAnswer: string;
  keyPoints: string[];
  toc: TocItem[];
  ctaLabel?: string;
  ctaDescription?: string;
};

const contentComponents: Record<string, React.ComponentType> = {
  'blog-1': Blog1Content,
  'blog-2': Blog2Content,
  'blog-3': Blog3Content,
  'blog-4': Blog4Content,
  'blog-5': Blog5Content,
  'blog-6': Blog6Content,
  'blog-7': Blog7Content,
  'blog-8': Blog8Content,
  'blog-9': Blog9Content,
  'blog-10': Blog10Content,
  'blog-11': Blog11Content,
  'blog-12': Blog12Content,
  'blog-13': Blog13Content,
  'blog-14': Blog14Content,
  'blog-15': Blog15Content,
  'blog-16': Blog16Content,
  'blog-17': Blog17Content,
  'blog-18': Blog18Content,
  'blog-19': Blog19Content,
  'blog-20': Blog20Content,
  'blog-21': Blog21Content,
  'blog-22': Blog22Content,
  'blog-23': Blog23Content,
  'blog-24': Blog24Content,
};

const articleExperiences: Record<string, ArticleExperience> = {
  'blog-1': {
    quickAnswer: "Le bail notarié est un acte authentique qui sécurise la location et renforce les recours en cas d'impayés.",
    keyPoints: [
      "Force exécutoire et meilleure sécurité juridique",
      "Contrat clair pour bailleur et locataire",
      "Solution adaptée aux bailleurs qui veulent sécuriser leurs loyers",
    ],
    toc: [
      { id: 'definition', label: 'Définition' },
      { id: 'avantages', label: 'Avantages' },
      { id: 'reforme-2025', label: 'Réforme 2025' },
      { id: 'protection', label: 'Protection des parties' },
    ],
    ctaLabel: 'Créer mon bail notarié',
    ctaDescription: "Préparez votre dossier en ligne puis transmettez-le à un notaire partenaire.",
  },
  'blog-2': {
    quickAnswer: "Établir un bail notarié suppose surtout de réunir un dossier complet, puis de passer par la vérification et la signature notariales.",
    keyPoints: [
      "Checklist des pièces à réunir",
      "Étapes claires de la constitution du dossier à la signature",
      "Réduction des retards grâce à un dossier complet dès le départ",
    ],
    toc: [
      { id: 'checklist-rapide', label: 'Checklist rapide' },
      { id: 'etape1', label: 'Constituer le dossier' },
      { id: 'etape5', label: 'Vérification par le notaire' },
      { id: 'etape6', label: 'Signature de l’acte' },
      { id: 'delais-reels', label: 'Délais réels' },
    ],
    ctaLabel: 'Commencer mon dossier',
    ctaDescription: "Gagnez du temps avec un parcours guidé et les bonnes pièces dès le départ.",
  },
  'blog-3': {
    quickAnswer: "La force exécutoire permet au bail notarié d'offrir un recouvrement beaucoup plus efficace qu'un bail sous seing privé.",
    keyPoints: [
      "Titre exécutoire attaché à l’acte authentique",
      "Recouvrement plus rapide en cas d’impayés",
      "L’expulsion reste toutefois soumise au juge",
    ],
    toc: [
      { id: 'definition', label: 'Définition' },
      { id: 'pourquoi', label: 'Pourquoi cela fonctionne' },
      { id: 'benefices-bailleur', label: 'Bénéfices concrets' },
      { id: 'limites', label: 'Limites' },
    ],
  },
  'blog-4': {
    quickAnswer: "Le bail notarié coûte plus cher au départ, mais il apporte un niveau de sécurité juridique et de recouvrement supérieur au bail classique.",
    keyPoints: [
      "Comparaison coût / sécurité / recours",
      "Article utile pour choisir selon votre profil de bailleur",
      "Décision plus simple grâce au tableau comparatif",
    ],
    toc: [],
  },
  'blog-5': {
    quickAnswer: "Le bail notarié doit respecter les obligations du droit locatif tout en ajoutant les garanties propres à l'acte authentique.",
    keyPoints: [
      "Mentions obligatoires du bail et diagnostics",
      "Formalités renforcées par l’authentification notariale",
      "Bon article pour éviter les clauses fragiles",
    ],
    toc: [
      { id: 'definition', label: 'Définition' },
      { id: 'obligations-communes', label: 'Obligations communes' },
      { id: 'obligations-notarie', label: 'Obligations renforcées' },
      { id: 'pour-qui', label: 'Pour qui ?' },
    ],
  },
  'blog-6': {
    quickAnswer: "Le coût d’un bail notarié d’habitation s’estime à environ la moitié du loyer hors charges + 200 € de frais notariés, plus 40 € de procuration par personne.",
    keyPoints: [
      "Réponses claires sur le prix, les frais et le partage",
      "Exemples concrets selon le loyer mensuel",
    ],
    toc: [
      { id: 'reponse-rapide', label: 'Réponse rapide' },
      { id: 'tarif-reglemente', label: 'Tarif réglementé' },
      { id: 'exemple-chiffre', label: 'Exemple chiffré' },
      { id: 'repartition-frais', label: 'Qui paie ?' },
      { id: 'a-retenir', label: 'À retenir' },
    ],
    ctaLabel: 'Constituer mon dossier',
    ctaDescription: "Obtenez un cadrage simple sur le coût et les pièces à fournir pour votre bail.",
  },
  'blog-7': {
    quickAnswer: "La procuration notariale permet de signer un bail notarié à distance sans perdre la sécurité de l'acte authentique.",
    keyPoints: [
      "Solution utile pour expatriés et signataires éloignés",
      "Maintien de la sécurité notariale",
      "Parcours plus fluide qu’un rendez-vous physique unique",
    ],
    toc: [
      { id: 'definition', label: 'Définition' },
      { id: 'cas-usage', label: 'Cas d’usage' },
      { id: 'cout', label: 'Coût' },
      { id: 'notre-service', label: 'Notre service' },
      { id: 'a-retenir', label: 'À retenir' },
    ],
  },
  'blog-8': {
    quickAnswer: "Depuis la réforme 2025, le bail notarié renforce encore la capacité de recouvrement rapide des loyers impayés, notamment via la saisie sur salaire.",
    keyPoints: [
      "Sujet fort pour bailleurs sensibles au risque d’impayé",
      "Angle juridique différenciant",
    ],
    toc: [
      { id: 'titre-executoire', label: 'Titre exécutoire' },
      { id: 'processus', label: 'Processus' },
      { id: 'quotite', label: 'Quotité saisissable' },
      { id: 'conclusion', label: 'Conclusion' },
    ],
  },
  'blog-9': {
    quickAnswer: "Les diagnostics immobiliers influencent directement la validité du dossier locatif et la sécurité juridique du bail.",
    keyPoints: [
      "Validité illimitée, temporaire ou volatile selon le diagnostic (DPE, électricité, gaz, amiante, plomb, ERP)",
      "Un diagnostic périmé peut annuler votre bail ou bloquer votre vente",
      "Risques juridiques : annulation, responsabilité pénale, sanction indécence (logements G interdits à la location)",
    ],
    toc: [
      { id: 'illimites', label: 'Validité illimitée' },
      { id: 'temporaires', label: 'Validité temporaire' },
      { id: 'volatiles', label: 'Risques, termites et bruit' },
      { id: 'tableau', label: 'Tableau récapitulatif' },
      { id: 'risques', label: 'Risques juridiques' },
    ],
  },
  'blog-10': {
    quickAnswer: "Le bail notarié n’évite pas l’intervention du juge pour expulser, mais il donne un avantage décisif pour le recouvrement des sommes dues.",
    keyPoints: [
      "Clarifie un sujet juridique souvent mal compris",
      "Met en avant le titre exécutoire et la réaction rapide",
    ],
    toc: [
      { id: 'expulsion', label: 'Expulsion' },
      { id: 'titre-executoire', label: 'Titre exécutoire' },
      { id: 'securisation', label: 'Sécurisation financière' },
      { id: 'conclusion', label: 'Conclusion' },
    ],
  },
  'blog-11': {
    quickAnswer: "Le bail authentique est un bail notarié : un bail de location signé devant notaire, sous forme d’acte authentique, avec une protection juridique renforcée.",
    keyPoints: [
      "Définition, prix, procédure et différences avec un bail classique",
    ],
    toc: [
      { id: 'reponse-rapide-bail-authentique', label: 'Réponse rapide' },
      { id: 'avantages-bail-authentique', label: 'Avantages' },
      { id: 'prix-bail-authentique', label: 'Prix' },
      { id: 'procedure-bail-authentique', label: 'Procédure' },
      { id: 'difference-bail-authentique-classique', label: 'Différences' },
    ],
    ctaLabel: 'Constituer mon dossier',
    ctaDescription: "Accédez à l’acte authentique avec un parcours plus simple et un dossier préparé en ligne.",
  },
  'blog-12': {
    quickAnswer: "BailNotarie est une plateforme digitale qui prépare, structure et transmet les dossiers de bail notarié à des notaires partenaires.",
    keyPoints: [
      "Clarifie le positionnement du service",
    ],
    toc: [
      { id: 'positionnement-bailnotarie', label: 'Positionnement' },
      { id: 'ce-que-bailnotarie-fait', label: 'Ce que fait la plateforme' },
      { id: 'pourquoi-confier', label: 'Pourquoi nous confier vos dossiers' },
      { id: 'a-qui-sadresse', label: 'À qui cela s’adresse' },
    ],
  },
  'blog-13': {
    quickAnswer: "Le bail commercial notarié sécurise davantage un bail 3/6/9 grâce à l’acte authentique, à la date certaine et à un meilleur cadre de recouvrement.",
    keyPoints: [
      "Explique le rôle du notaire, le coût et les obligations",
      "Très adapté aux bailleurs et exploitants professionnels",
    ],
    toc: [
      { id: 'reponse-rapide-bail-commercial', label: 'Réponse rapide' },
      { id: 'acte-authentique-securite', label: 'Acte authentique' },
      { id: 'enregistrement-bail-commercial', label: 'Enregistrement' },
      { id: 'notaire-obligatoire-bail-commercial', label: 'Notaire obligatoire ?' },
      { id: 'cout-bail-commercial-notarie', label: 'Coût' },
    ],
    ctaLabel: 'Constituer mon dossier',
    ctaDescription: "Préparez un dossier plus propre avant transmission au notaire ou à votre conseil.",
  },
  'blog-14': {
    quickAnswer: "Le bail dérogatoire permet de louer un local commercial hors statut des baux commerciaux, dans une limite stricte de 36 mois et avec un risque réel de requalification.",
    keyPoints: [
      "Sujet juridique précis à forte valeur longue traîne",
      "Durée maximale, requalification et article L.145-5",
      "Très utile pour sécuriser un bail de courte durée",
    ],
    toc: [
      { id: 'reponse-rapide-bail-derogatoire', label: 'Réponse rapide' },
      { id: 'definition-juridique', label: 'Définition juridique' },
      { id: 'conditions-validite', label: 'Conditions de validité' },
      { id: 'risque-requalification', label: 'Requalification' },
      { id: 'conseils-pratiques-bail-derogatoire', label: 'Conseils pratiques' },
    ],
    ctaLabel: 'Constituer mon dossier',
    ctaDescription: "Sécurisez la rédaction et les échéances clés avant de signer votre contrat.",
  },
  'blog-15': {
    quickAnswer: "Le bail commercial est un contrat de location d'un local commercial pour 9 ans minimum, avec droit au renouvellement et indemnité d'éviction. La règle des 3/6/9 permet au locataire de partir à chaque période triennale.",
    keyPoints: [
      "Définition, conditions d'éligibilité et caractéristiques essentielles",
      "Règle des 3/6/9, loyer, renouvellement, résiliation et indemnité d'éviction",
      "Rôle du notaire, bail commercial notarié et tarifs 2026",
    ],
    toc: [
      { id: 'definition-bail-commercial', label: 'Définition' },
      { id: 'duree-bail-commercial-3-6-9', label: 'Durée : la règle des 3/6/9' },
      { id: 'conditions-eligibilite-bail-commercial', label: "Conditions d'éligibilité" },
      { id: 'contenu-bail-commercial', label: 'Contenu obligatoire' },
      { id: 'loyer-bail-commercial', label: 'Loyer et indexation' },
      { id: 'renouvellement-bail-commercial', label: 'Renouvellement' },
      { id: 'resiliation-bail-commercial', label: 'Résiliation' },
      { id: 'role-notaire-bail-commercial', label: 'Rôle du notaire' },
      { id: 'prix-bail-commercial', label: 'Prix et honoraires' },
      { id: 'bail-commercial-vs-professionnel', label: 'Bail commercial vs professionnel' },
    ],
    ctaLabel: 'Constituer mon dossier de bail commercial',
    ctaDescription: "Préparez votre dossier en ligne et transmettez-le à un notaire partenaire pour sécuriser votre bail commercial.",
  },
  'blog-16': {
    quickAnswer: "La location nue offre plus de stabilité (bail de 3 ans, rotation faible, revenus fonciers), tandis que la location meublée offre plus de souplesse et des avantages fiscaux (bail d'1 an, régime BIC, amortissement). Le choix dépend de votre objectif de rentabilité, de votre fiscalité et du profil de locataire visé.",
    keyPoints: [
      "Durée du bail, préavis et profil de locataire selon le type de location",
      "Fiscalité : revenus fonciers (nue) vs BIC et amortissement (meublée)",
      "Le bail notarié sécurise aussi bien une location nue qu'une location meublée",
    ],
    toc: [
      { id: 'tableau-comparatif', label: 'Comparatif en un coup d\'œil' },
      { id: 'location-nue', label: 'La location nue : plus de stabilité' },
      { id: 'location-meublee', label: 'La location meublée : plus de souplesse' },
      { id: 'fiscalite', label: 'Quelle fiscalité ?' },
      { id: 'que-choisir', label: 'Nue ou meublée : que choisir ?' },
      { id: 'bail-notarie', label: 'Et le bail dans tout ça ?' },
      { id: 'resume', label: 'En résumé' },
    ],
    ctaLabel: 'Constituer mon dossier de bail notarié',
    ctaDescription: "Que vous louiez vide ou meublé, préparez votre dossier de bail notarié en ligne et sécurisez votre location.",
  },
  'blog-17': {
    quickAnswer: "Le préavis du locataire est de 3 mois pour une location vide et de 1 mois pour une location meublée. En location vide, il passe à 1 mois en zone tendue ou en cas de premier emploi, mutation, perte d'emploi, raison de santé, RSA ou AAH, ou attribution d'un logement social, à condition d'indiquer et de justifier le motif dans la lettre de congé. Le délai court à la réception du courrier.",
    keyPoints: [
      "3 mois en vide, 1 mois en meublé, en zone tendue ou avec un motif justifié",
      "Le délai court à la réception de la lettre, pas à son envoi",
      "Calculateur de date de fin et lettre de congé pré-remplie",
    ],
    toc: [
      { id: 'duree-preavis', label: '1 mois ou 3 mois ?' },
      { id: 'calculateur-preavis', label: 'Calculer mon préavis' },
      { id: 'preavis-zone-tendue', label: 'Zone tendue' },
      { id: 'motifs-preavis-1-mois', label: 'Motifs de préavis réduit' },
      { id: 'preavis-location-meublee', label: 'Location meublée' },
      { id: 'lettre-preavis', label: 'Envoyer sa lettre' },
      { id: 'date-preavis', label: 'Date de fin du préavis' },
    ],
    ctaLabel: 'Préparer mon bail notarié',
    ctaDescription: "Propriétaire : profitez du préavis pour relouer avec un bail notarié, préparé en ligne.",
  },
  'blog-18': {
    quickAnswer: "L'état des lieux de sortie se fait à la remise des clés et se compare à l'état des lieux d'entrée. Seules les dégradations imputables au locataire peuvent être retenues sur le dépôt de garantie, pas l'usure normale (vétusté). Il ne peut pas être facturé au locataire et, en cas de blocage, un commissaire de justice peut l'établir, à frais partagés.",
    keyPoints: [
      "Comparer point par point avec l'état des lieux d'entrée",
      "Vétusté ou dégradation : simulateur de grille de vétusté",
      "Désaccord : réserves, commissaire de justice, conciliation",
    ],
    toc: [
      { id: 'etat-des-lieux-entree-sortie', label: 'Entrée et sortie' },
      { id: 'preparer-etat-des-lieux', label: 'Préparer la sortie' },
      { id: 'contenu-etat-des-lieux', label: 'Contenu obligatoire' },
      { id: 'vetuste-degradation', label: 'Vétusté ou dégradation' },
      { id: 'simulateur-vetuste', label: 'Simulateur de vétusté' },
      { id: 'litige-etat-des-lieux', label: 'En cas de désaccord' },
      { id: 'depot-de-garantie', label: 'Effet sur le dépôt' },
    ],
    ctaLabel: 'Constituer mon dossier',
    ctaDescription: "Pour votre prochaine location, préparez un bail notarié en ligne avec un dossier complet.",
  },
  'blog-19': {
    quickAnswer: "Le loyer peut être révisé une fois par an seulement si le bail contient une clause de révision. Nouveau loyer = loyer hors charges × nouvel IRL ÷ IRL du même trimestre de l'année précédente. Le bailleur a un an pour la demander, sans effet rétroactif, et la révision est interdite pour les logements classés F ou G.",
    keyPoints: [
      "Clause de révision obligatoire, une fois par an",
      "Calculateur avec les indices IRL officiels de l'Insee",
      "Pas de rattrapage rétroactif, révision gelée en DPE F et G",
    ],
    toc: [
      { id: 'conditions-revision', label: 'Conditions' },
      { id: 'irl', label: 'L’indice IRL' },
      { id: 'calculateur-irl', label: 'Calculer ma révision' },
      { id: 'calcul-revision', label: 'La formule' },
      { id: 'revision-oubliee', label: 'Hausse oubliée' },
      { id: 'dpe-f-g', label: 'Logements F et G' },
      { id: 'contester-augmentation', label: 'Contester' },
    ],
    ctaLabel: 'Préparer mon bail notarié',
    ctaDescription: "Une clause de révision vérifiée par le notaire, et un titre exécutoire en cas d'impayé.",
  },
  'blog-20': {
    quickAnswer: "Le dépôt de garantie est plafonné à 1 mois de loyer hors charges en location vide et à 2 mois en meublé ; il est interdit en bail mobilité. Il doit être restitué dans le mois suivant la remise des clés si l'état des lieux est conforme, dans les 2 mois sinon. Chaque mois de retard commencé majore le solde de 10 % du loyer.",
    keyPoints: [
      "Plafond : 1 mois en vide, 2 mois en meublé",
      "Restitution sous 1 ou 2 mois après la remise des clés",
      "Calculateur de plafond, de date limite et de pénalité",
    ],
    toc: [
      { id: 'depot-ou-caution', label: 'Dépôt ou caution ?' },
      { id: 'montant-depot', label: 'Montant maximal' },
      { id: 'calculateur-depot-garantie', label: 'Calculateur' },
      { id: 'retenues', label: 'Retenues autorisées' },
      { id: 'delai-restitution', label: 'Délai de restitution' },
      { id: 'caution-non-rendue', label: 'Caution non rendue' },
    ],
    ctaLabel: 'Préparer mon bail notarié',
    ctaDescription: "Le dépôt couvre un ou deux mois : le bail notarié protège vos loyers au-delà.",
  },
  'blog-21': {
    quickAnswer: "Un propriétaire ne peut récupérer son logement loué qu'à l'échéance du bail et pour l'un de trois motifs : reprise pour y habiter ou y loger un proche, vente, ou motif légitime et sérieux. Le locataire doit recevoir le congé au moins 6 mois avant l'échéance en location vide, 3 mois en meublé, avec la notice d'information en location vide.",
    keyPoints: [
      "Congé à l'échéance du bail, pour reprise, vente ou motif sérieux",
      "6 mois de préavis en vide, 3 mois en meublé : calculez votre date limite",
      "Locataire âgé, achat récent : des protections à vérifier",
    ],
    toc: [
      { id: 'recuperer-son-logement', label: 'Le principe' },
      { id: 'calculateur-conge-bailleur', label: 'Calculer ma date limite' },
      { id: 'conge-pour-reprise', label: 'Congé pour reprise' },
      { id: 'conge-pour-vente', label: 'Congé pour vente' },
      { id: 'delai-conge', label: 'Délais' },
      { id: 'lettre-conge-reprise', label: 'Documents à joindre' },
      { id: 'locataire-protege', label: 'Cas particuliers' },
      { id: 'locataire-reste', label: 'Si le locataire reste' },
    ],
    ctaLabel: 'Préparer mon bail notarié',
    ctaDescription: "Préparez votre prochain bail notarié en ligne, avec un dossier complet dès la signature.",
  },
  'blog-22': {
    quickAnswer: "Pour choisir un locataire fiable, comparez chaque dossier avec les mêmes critères objectifs : ressources justifiées et régulières, cohérence des pièces, rapport entre revenus et loyer, garanties. Les justificatifs exigibles sont limités par décret (identité, domicile, activité, ressources) : réclamer un relevé bancaire ou un casier judiciaire est interdit.",
    keyPoints: [
      "Liste fermée des justificatifs : identité, domicile, activité, ressources",
      "Calculateur de taux d'effort et règle des 3 fois le loyer",
      "Vérifier un avis d'impôt et repérer les incohérences",
    ],
    toc: [
      { id: 'criteres-objectifs', label: 'Critères objectifs' },
      { id: 'dossier-locataire-documents', label: 'Documents autorisés' },
      { id: 'regle-3-fois-loyer', label: 'Règle des 3 fois le loyer' },
      { id: 'calculateur-solvabilite', label: 'Calculer le taux d’effort' },
      { id: 'verifier-dossier-locataire', label: 'Vérifier un dossier' },
      { id: 'garanties', label: 'Garanties' },
      { id: 'avant-signature', label: 'Avant la signature' },
    ],
    ctaLabel: 'Préparer mon bail notarié',
    ctaDescription: "Locataire trouvé ? Signez un bail notarié, titre exécutoire en cas d'impayé.",
  },
  'blog-23': {
    quickAnswer: "Un locataire ne peut sous-louer qu'avec l'accord écrit du bailleur, qui porte aussi sur le montant du sous-loyer, plafonné au loyer au m² du bail principal. Face à une sous-location illégale, conservez les preuves, demandez des explications par écrit et faites examiner le dossier : résiliation du bail, restitution des sous-loyers et dommages et intérêts peuvent être demandés en justice.",
    keyPoints: [
      "Sous-location : accord écrit du bailleur sur le principe et le prix",
      "Calculateur du sous-loyer maximum au m²",
      "Preuves, courrier, sanctions : réagir sans se mettre en faute",
    ],
    toc: [
      { id: 'sous-location-autorisation', label: 'Le principe' },
      { id: 'calculateur-sous-loyer', label: 'Calculer le sous-loyer maximum' },
      { id: 'comment-savoir-locataire-sous-loue', label: 'Repérer une sous-location' },
      { id: 'prouver-sous-location', label: 'Réunir des preuves' },
      { id: 'que-faire-locataire-sous-loue', label: 'Première démarche' },
      { id: 'sanctions-sous-location-illegale', label: 'Sanctions' },
      { id: 'sous-location-airbnb', label: 'Sous-location Airbnb' },
      { id: 'erreurs-proprietaire', label: 'Erreurs à éviter' },
    ],
    ctaLabel: 'Préparer mon bail notarié',
    ctaDescription: "Préparez votre prochain bail avec des clauses claires, relues par un notaire.",
  },
  'blog-24': {
    quickAnswer: "Depuis le 1er octobre 2026, les baux de résidence principale (vide, meublé, colocation à bail unique) conclus ou renouvelés suivent les nouveaux contrats types du décret du 6 juillet 2026 : clause résolutoire intégrée, mention d'une éventuelle obligation de résidence principale, téléphone facultatif. Depuis le 18 octobre 2026, une nouvelle notice d'information doit être jointe. Les baux en cours n'ont pas à être réécrits.",
    keyPoints: [
      "Nouveaux contrats types pour les baux signés depuis le 1er octobre 2026",
      "Clause résolutoire : commandement de payer et délai de 6 semaines",
      "Nouvelle notice d'information depuis le 18 octobre 2026",
    ],
    toc: [
      { id: 'contrats-concernes', label: 'Contrats concernés' },
      { id: 'verifier-modele-bail', label: 'Vérifier mon modèle' },
      { id: 'clause-resolutoire-bail', label: 'Clause résolutoire' },
      { id: 'commandement-de-payer-6-semaines', label: 'Délai de 6 semaines' },
      { id: 'obligation-residence-principale', label: 'Résidence principale' },
      { id: 'numero-telephone-bail', label: 'Téléphone' },
      { id: 'notice-information-2026', label: 'Nouvelle notice' },
      { id: 'verifier-avant-signature', label: 'Checklist' },
    ],
    ctaLabel: 'Préparer mon bail notarié',
    ctaDescription: "Un bail à jour des textes de 2026, rédigé et authentifié par un notaire.",
  },
};

function getArticleExperience(article: any): ArticleExperience {
  return articleExperiences[article.id] || {
    quickAnswer: article.description,
    keyPoints: [
      "Réponse claire, pratique et à jour",
      "Lecture pensée pour aller à l’essentiel rapidement",
      "Lien direct vers la constitution de votre dossier si besoin",
    ],
    toc: [],
    ctaLabel: 'Constituer mon dossier',
    ctaDescription: "Préparez votre dossier de bail notarié en ligne avec un parcours simple et clair.",
  };
}

function toIsoDate(value: Date | string): string {
  return new Date(value).toISOString().split('T')[0];
}

interface BlogPageClientProps {
  article: any;
  faqItems?: Array<{ question: string; answer: string }>;
}

export function BlogPageClient({ article, faqItems = [] }: BlogPageClientProps) {
  const commentsSectionRef = useRef<CommentsSectionRef>(null);
  const readTime = (article as any).readTime || calculateReadTime(article.content || article.description || '');
  const displayTitle = article.metaTitle || article.title;
  const hasDifferentEditorialTitle = Boolean(article.metaTitle && article.metaTitle !== article.title);
  const articleExperience = getArticleExperience(article);
  // "Mis a jour le" n'est affiche que si le contenu a reellement ete revise
  // apres publication : afficher une date de mise a jour identique a la date de
  // publication n'apporte rien et brouille le signal de fraicheur.
  const relatedLinks = getRelatedLinksWithMedia(article.slug, blogData);
  const hasBeenUpdated =
    Boolean(article.updatedAt) &&
    new Date(article.updatedAt).getTime() > new Date(article.createdAt).getTime();
  const shareUrl = `${process.env.NEXT_PUBLIC_URL || 'https://www.bailnotarie.fr'}/blog/${article.slug}`;

  const handleCommentClick = () => {
    commentsSectionRef.current?.openModal();
  };

  const handleTocClick = (e: React.MouseEvent<HTMLAnchorElement>, targetId: string) => {
    e.preventDefault();
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.history.pushState(null, '', `#${targetId}`);
    }
  };

  return (
    <main className="min-h-screen bg-gray-50 pb-28 lg:pb-0">
      <section className="relative min-h-[39vh] md:min-h-[40vh] overflow-hidden">
        <ArticleImage
          src={article.imageUrl || "/og-cover-v3.png"}
          alt={article.title}
          fill
          sizes="100vw"
          className="object-cover"
          priority
        />
        <div className="absolute inset-0 bg-linear-to-t from-black/85 via-black/50 to-black/25" />
        {article.imageCredit?.name && (
          <p className="absolute bottom-2 right-3 z-10 text-[10px] text-white/55">
            Photo{' '}
            <a
              href={article.imageCredit.profileUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="underline hover:text-white/80"
            >
              {article.imageCredit.name}
            </a>{' '}
            sur{' '}
            <a
              href="https://unsplash.com"
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="underline hover:text-white/80"
            >
              Unsplash
            </a>
          </p>
        )}
        <div className="absolute inset-0 flex items-end pt-21">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-24 pb-12 md:pb-25 w-full">
          
            <div className="max-w-6xl space-y-4">
              <Badge variant="secondary" className="bg-white/20 text-white border-white/30">
                {article.category.name}
              </Badge>

              <h1 className="text-2xl md:text-5xl font-bold text-white leading-tight text-balance">
                {displayTitle}
              </h1>
              {hasDifferentEditorialTitle && (
                <p className="text-white/85 text-base md:text-lg">
                  {article.title}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-4 md:gap-6 text-white/80 text-sm">
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4" />
                  <span>Équipe BailNotarie</span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4" />
                  <span>
                    Publié le <time dateTime={toIsoDate(article.createdAt)}>{formatDate(article.createdAt)}</time>
                  </span>
                </div>
                {hasBeenUpdated && (
                  <div className="flex items-center gap-2">
                    <RefreshCw className="h-4 w-4" />
                    <span>
                      Mis à jour le{' '}
                      <time dateTime={toIsoDate(article.updatedAt)}>{formatDate(article.updatedAt)}</time>
                    </span>
                  </div>
                )}
              </div>

            </div>
          </div>
        </div>
      </section>

      <section className="relative -mt-10 md:-mt-14 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-white rounded-2xl border shadow-lg p-5 md:p-8">
            <div className="flex flex-col gap-4">
              <div>
                <Link
                  href="/blog"
                  className="inline-flex items-center text-blue-700 hover:text-blue-800 transition-colors mb-2"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Retour au blog
                </Link>
                <div className="flex justify-between w-full items-center gap-2">
                  <div className="inline-flex items-center rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 mb-4">
                    Réponse rapide
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2 mb-4">
                    <ShareButtonSimple
                      url={shareUrl}
                      title={article.title}
                      description={article.description}
                      variant="outline"
                      onlyIcon={true}
                      size="sm"
                      className=" text-blue-700 border-white/50 rounded-xl"
                    />
                    <CommentButton
                      variant="outline"
                      size="sm"
                      className=" text-blue-700 border-white/50  rounded-xl"
                      onCommentClick={handleCommentClick}
                      onlyIcon={true}
                    />
                 </div>
                </div>
                
                <p className="text-base md:text-lg text-gray-800 leading-relaxed">
                  {articleExperience.quickAnswer}
                </p>
              </div>

            </div>

            {articleExperience.toc.length > 0 && (
              <div className="mt-6 border-t border-gray-100 pt-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-gray-900 mb-3">
                  <FileText className="h-4 w-4 text-blue-600" />
                  Dans cet article
                </div>
                <div className="flex flex-wrap gap-2">
                  {articleExperience.toc.map((item) => (
                    <a
                      key={item.id}
                      href={`#${item.id}`}
                      onClick={(e) => handleTocClick(e, item.id)}
                      className="inline-flex items-center rounded-full border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 hover:border-blue-200 hover:text-blue-700 transition-colors"
                    >
                      {item.label}

                      <ArrowUpRight className="ml-2 h-4 w-4" />
                    </a>
                  ))}
                    <a
                      href={faqItems.length > 0 ? '#faq-visible' : '#comments-section'}
                      onClick={(e) => handleTocClick(e, faqItems.length > 0 ? 'faq-visible' : 'comments-section')}
                      className="inline-flex items-center rounded-full border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 hover:border-blue-200 hover:text-blue-700 transition-colors"
                    >
                      {faqItems.length > 0 ? 'Voir la FAQ' : 'Poser une question'}
                      <ArrowUpRight className="ml-2 h-4 w-4" />
                    </a>

                </div>
              </div>
            )}

               {articleExperience.keyPoints.length > 0 && (
                  <div className="hidden sm:grid sm:grid-cols-3 pt-5 border-t border-gray-100 gap-3 mt-6">
                    {articleExperience.keyPoints.map((point) => (
                      <div key={point} className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                        <div className="flex items-start gap-2">
                          <CheckCircle2 className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" />
                          <p className="text-sm text-gray-700">{point}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
          </div>
        </div>
      </section>

      <section className="pb-16 pt-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 blog-content-anchors">
              <article className="prose prose-lg max-w-none prose-h2:text-gray-900 prose-h3:text-gray-900">
                <div className="bg-white rounded-2xl border shadow-sm pt-5 pb-8 px-5 sm:px-8">
                  {(() => {
                    const articleId = article.id;
                    const ContentComponent = contentComponents[articleId];

                    if (ContentComponent) {
                      const Component = ContentComponent;
                      return <Component />;
                    }

                    return <div dangerouslySetInnerHTML={{ __html: article.content || '' }} />;
                  })()}

                  {faqItems.length > 0 && (
                    <section aria-labelledby="faq-visible" className="mt-12">
                      <h2 id="faq-visible" className="text-2xl font-bold text-gray-900 mb-6">
                        Questions fréquentes
                      </h2>
                      <div className="space-y-4">
                        {faqItems.map((faq, index) => (
                          <div key={`${faq.question}-${index}`} className="border border-gray-200 rounded-lg p-4">
                            <h3 className="text-lg font-semibold text-gray-900 mb-2">{faq.question}</h3>
                            <p className="text-gray-700">{faq.answer}</p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {relatedLinks.length > 0 && (
                    <section aria-labelledby="pour-aller-plus-loin" className="mt-12 not-prose">
                      <Card className="p-6 rounded-2xl">
                        <h2
                          id="pour-aller-plus-loin"
                          className="font-semibold text-gray-900 mb-4 mt-0"
                        >
                          Pour aller plus loin
                        </h2>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {relatedLinks.map((link) => (
                            <Link
                              key={link.href}
                              href={link.href}
                              className="block group rounded-xl p-2 no-underline hover:bg-gray-50 transition-colors"
                            >
                              <div className="flex gap-3">
                                <RelatedThumbnail
                                  src={link.image}
                                  className="rounded object-cover object-right h-[60px] w-[60px] shrink-0 bg-gray-100"
                                />
                                <div className="min-w-0">
                                  <h3 className="font-medium text-sm group-hover:text-blue-600 transition-colors line-clamp-2 text-gray-900 mt-0 mb-0">
                                    {link.label}
                                  </h3>
                                  <p className="text-xs text-gray-500 mt-1 mb-0 line-clamp-2">
                                    {link.hint}
                                  </p>
                                </div>
                              </div>
                            </Link>
                          ))}
                        </div>
                      </Card>
                    </section>
                  )}
                </div>
              </article>

              <div className="mt-8 rounded-2xl border border-blue-200 bg-linear-to-br from-blue-50 to-indigo-50 p-6">
                <div className="flex flex-col  md:justify-between gap-5">
                  <div>
                    <p className="text-sm font-semibold text-blue-700 mb-2">Besoin d'aide pour passer à l'acte ?</p>
                    <h3 className="text-xl font-bold text-gray-900 mb-2">
                      Constituez votre dossier de bail notarié plus simplement
                    </h3>
                    <p className="text-sm text-gray-700">
                      Un parcours plus clair, des pièces mieux préparées et une transmission plus fluide vers le notaire.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-2 gap-3 text-xs text-gray-600">
                    <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" /> France entière</div>
                    <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" /> 100% en ligne</div>
                    <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" /> Notaires partenaires</div>
                    <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" /> Acte authentique</div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 sm:self-end">
                    <a
                      href="tel:0768098624"
                      className="inline-flex items-center justify-center rounded-md border border-gray-300 bg-white px-4 py-3 text-sm font-medium text-gray-800 hover:bg-gray-50 transition-colors"
                    >
                      <PhoneCall className="mr-2 h-4 w-4" />
                      Appeler maintenant
                    </a>
                    <Link
                      href="/commencer"
                      className="inline-flex items-center justify-center rounded-md bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
                    >
                      {articleExperience.ctaLabel || 'Créer mon bail notarié'}
                    </Link>
                  </div>
                </div>
              </div>

              <div id="comments-section" className="sm:mt-12 mt-0">
                <CommentsSection
                  ref={commentsSectionRef}
                  articleId={article.id}
                  comments={article.comments}
                />
              </div>

            </div>

            <div className="space-y-6 lg:sticky lg:top-24 lg:self-start">
              <div className="hidden lg:block bg-white rounded-2xl shadow-sm border p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 mb-2">
                  Action rapide
                </p>
                <h3 className="font-semibold text-gray-900 mb-2">
                  Préparer votre bail notarié
                </h3>
                <p className="text-sm text-gray-600 mb-4">
                  Transformez votre lecture en dossier concret, prêt à avancer vers la signature.
                </p>
                <div className="space-y-2">
                  <Link
                    href="/commencer"
                    className="inline-flex w-full items-center justify-center rounded-md bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
                  >
                    {articleExperience.ctaLabel || 'Créer mon bail notarié'}
                  </Link>
                  <a
                    href="tel:0768098624"
                    className="inline-flex w-full items-center justify-center rounded-md border border-gray-300 bg-white px-4 py-3 text-sm font-medium text-gray-800 hover:bg-gray-50 transition-colors"
                  >
                    <PhoneCall className="mr-2 h-4 w-4" />
                    Appeler
                  </a>
                </div>
              </div>

              {articleExperience.toc.length > 0 && (
                <div className="hidden lg:block bg-white rounded-2xl shadow-sm border p-5">
                  <h3 className="font-semibold text-gray-900 mb-4">Dans cet article</h3>
                  <div className="space-y-2">
                    {articleExperience.toc.map((item) => (
                      <a
                        key={item.id}
                        href={`#${item.id}`}
                        onClick={(e) => handleTocClick(e, item.id)}
                        className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 hover:text-blue-700 transition-colors"
                      >
                        <span>{item.label}</span>
                        <ChevronRight className="h-4 w-4" />
                      </a>
                    ))}
                     <a
                      href={faqItems.length > 0 ? '#faq-visible' : '#comments-section'}
                      onClick={(e) => handleTocClick(e, faqItems.length > 0 ? 'faq-visible' : 'comments-section')}
                      className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 hover:text-blue-700 transition-colors"
                    >
                      {faqItems.length > 0 ? 'Voir la FAQ' : 'Poser une question'}
                      <ChevronRight className="h-4 w-4" />
                    </a>
                  </div>
                </div>
              )}

              <div className="hidden lg:block bg-white rounded-2xl shadow-sm border p-5">
                <h3 className="font-semibold text-gray-900 mb-4">À retenir</h3>
                <div className="space-y-3">
                  {articleExperience.keyPoints.map((point) => (
                    <div key={point} className="flex items-start gap-2 text-sm text-gray-700">
                      <CheckCircle2 className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" />
                      <span>{point}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="hidden lg:block bg-white rounded-2xl shadow-sm border p-5">
                <h3 className="font-semibold text-gray-900 mb-4">Partager l'article</h3>
                <div className="space-y-2">
                  <ShareButtonSimple
                    url={shareUrl}
                    title={article.title}
                    description={article.description}
                    variant="outline"
                    size="sm"
                    className="w-full justify-start text-black"
                  />
                  <CommentButton
                    variant="outline"
                    size="sm"
                    className="w-full justify-start"
                    onCommentClick={handleCommentClick}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="lg:hidden fixed inset-x-4 bottom-4 z-40">
        <div className="rounded-2xl border border-gray-200 bg-white/95 backdrop-blur shadow-xl p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 overflow-hidden">
              <p className="text-xs font-semibold text-blue-700">Besoin d'aller plus loin ?</p>
              <p className="text-sm text-gray-700 whitespace-nowrap">
                <span className="inline-block animate-marquee">
                  Préparez votre dossier de bail notarié en ligne.
                </span>
              </p>
            </div>
            
            <div className="flex items-center gap-2 shrink-0">
              <a
                href="tel:0768098624"
                className="inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800"
                aria-label="Appeler maintenant"
              >
                <PhoneCall className="h-4 w-4" />
              </a>
              <Link
                href="/commencer"
                className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white"
              >
                Commencer
              </Link>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
