import type { Metadata } from 'next';

const SITE_URL = "https://www.bailnotarie.fr";

export interface PageMetadata {
  title: string;
  description: string;
  keywords: string[];
  /** chemin relatif (ex: "/", "/blog") — jamais de "#..." */
  canonical?: string;
  ogImage?: string;
  ogType?: 'website' | 'article';
  noIndex?: boolean;
}

export const defaultMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Bail notarié en ligne : prix, procédure et force exécutoire | BailNotarie",
    template: "%s | BailNotarie",
  },
  description:
    "Bail notarié en ligne pour propriétaires bailleurs : prix, procédure, signature et force exécutoire. Sécurisez votre location partout en France.",
  keywords: [
    "bail notarié",
    "bail notarié en ligne",
    "bail notarié France",
    "bail notarié en 1 semaine",
    "bail location notarié",
    "notaire bail habitation",
    "contrat de location notarié",
    "bail",
    "bail location",
    "contrat location",
    "bail location notarié",
    "force exécutoire",
    "procédures simplifiées",
    "protection juridique",
    "acte authentique",
    "notaire bail",
  ],
  robots: {
    index: true,
    follow: true,
    nocache: false,
    googleBot: {
      index: true,
      follow: true,
      noimageindex: false,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  alternates: {
    canonical: "/", // ✅ canonical globale
  },
  verification: {
    // ✅ uniquement le token
    google: "x_2ORStLKvXGVFbuibksag2S99sccQgdX387oacodLs",
  },
  icons: {
    icon: [
      { url: "/favicon.ico?v=2", type: "image/x-icon", sizes: "any" },
      { url: "/favicon-16x16.png?v=2", type: "image/png", sizes: "16x16" },
      { url: "/favicon-32x32.png?v=2", type: "image/png", sizes: "32x32" },
      { url: "/android-chrome-192x192.png?v=2", type: "image/png", sizes: "192x192" },
      { url: "/android-chrome-512x512.png?v=2", type: "image/png", sizes: "512x512" },
    ],
    apple: "/apple-touch-icon.png?v=2",
    shortcut: "/favicon.ico?v=2",
  },
  openGraph: {
    type: "website",
    locale: "fr_FR",
    url: `${SITE_URL}/`, // URL absolue pour Open Graph
    siteName: "BailNotarie",
    title: "Bail notarié en ligne : prix, procédure et force exécutoire | BailNotarie",
    description:
      "Bail notarié en ligne pour propriétaires bailleurs : prix, procédure, signature et force exécutoire. Sécurisez votre location partout en France.",
    images: [
      {
        url: "/og-cover-v3.png",
        width: 1200,
        height: 630,
        alt: "BailNotarie - Constituer votre dossier de bail notarié 100% en ligne",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Bail notarié en ligne : prix, procédure et force exécutoire | BailNotarie",
    description:
      "Bail notarié en ligne pour propriétaires bailleurs : prix, procédure, signature et force exécutoire. Sécurisez votre location partout en France.",
    site: "@bailnotarie",
    creator: "@bailnotarie",
    images: ["/og-cover-v3.png"],
  },
};

// utilitaire
const stripHash = (path: string) => path.split("#")[0] || "/";
const toAbsoluteUrl = (path: string) => new URL(path, SITE_URL).toString();

export function generatePageMetadata(pageData: PageMetadata): Metadata {
  // canonical propre, sans fragment
  const canonicalClean = stripHash(pageData.canonical ?? "/");
  const ogImage = pageData.ogImage || "/og-cover-v3.png";
  const canonicalAbsolute = toAbsoluteUrl(canonicalClean);
  const ogImageAbsolute = ogImage.startsWith("http") ? ogImage : toAbsoluteUrl(ogImage);

  return {
    title: pageData.title,
    description: pageData.description,
    keywords: pageData.keywords,
    robots: pageData.noIndex
      ? { index: false, follow: false }
      : {
          index: true,
          follow: true,
          nocache: false,
          googleBot: {
            index: true,
            follow: true,
            noimageindex: false,
            "max-video-preview": -1,
            "max-image-preview": "large",
            "max-snippet": -1,
          },
        },
    alternates: {
      canonical: canonicalClean, // ✅ relative + sans #
    },
    verification: {
      google: "x_2ORStLKvXGVFbuibksag2S99sccQgdX387oacodLs",
    },
    icons: defaultMetadata.icons,
    openGraph: {
      type: pageData.ogType || "website",
      locale: "fr_FR",
      url: canonicalAbsolute, // URL absolue pour éviter les ambiguïtés OG
      siteName: "BailNotarie",
      title: pageData.title,
      description: pageData.description,
      images: [
        {
          url: ogImageAbsolute,
          width: 1200,
          height: 630,
          alt: pageData.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: pageData.title,
      description: pageData.description,
      site: "@bailnotarie",
      creator: "@bailnotarie",
      images: [ogImageAbsolute],
    },
  };
}

// Exemples pages — mets des canonicals SANS #
export const pageMetadata = {
  home: {
    title:
      "Bail notarié en ligne : prix, procédure et force exécutoire | BailNotarie",
    description:
      "Bail notarié en ligne pour propriétaires bailleurs : prix, procédure, signature et force exécutoire. Sécurisez votre location partout en France.",
    keywords: [
      "bail notarié",
      "bail notarié en ligne",
      "bail notarié France",
      "bail notarié en 1 semaine",
      "bail location notarié",
      "notaire bail habitation",
      "contrat de location notarié",
      "bail",
      "bail location",
      "bail location notarié",
      "force exécutoire",
      "procédures simplifiées",
      "protection juridique",
      "acte authentique",
    ],
    canonical: "/",                // ✅ pas de "#"
    ogImage: "/og-cover-v3.png",
    ogType: "website" as const,
    noIndex: false,
  },


  blog: {
    // Le template du layout racine ajoute " | BailNotarie" : ne pas le repeter ici.
    title: "Blog : actualités et conseils sur le bail notarié",
    description:
      "Découvrez nos articles sur le bail notarié : actualités juridiques, conseils pratiques, nouvelles réglementations. Service dédié aux propriétaires bailleurs pour sécuriser leur bail d'habitation en France.",
    keywords: [
      "blog bail notarié",
      "actualités bail notarié",
      "conseils bail notarié",
      "réglementation bail",
      "loi bail notarié",
      "articles juridiques",
      "expertise notariale",
    ],
    canonical: "/blog",            // ✅ page distincte
    ogImage: "/og-cover-v3.png",
    ogType: "website" as const,
    noIndex: false,
  },

  notFound: {
    title: "Page introuvable",
    description:
      "La page que vous recherchez n'existe pas. Retrouvez nos services de bail notarié avec force exécutoire renforcée.",
    keywords: ["page introuvable", "erreur 404", "bail notarié", "services notaire"],
    canonical: "/404",
    ogImage: "/og-cover-v3.png",
    ogType: "website" as const,
    noIndex: true,
  },
  creerBailNotarié: {
    title: "Créer votre bail notarié en ligne",
    description:
      "Procédure de bail notarié en ligne, avec force exécutoire immédiate. +200 clients satisfaits.Service dédié aux propriétaires bailleurs pour sécuriser leur bail d'habitation en France.",
    keywords: [
      "créer un bail notarié en ligne",
      "créer un bail notarié en 1 semaine",
      "bail notarié en ligne",
      "bail notarié en 1 semaine",
      "bail location notarié",
      "notaire bail habitation",
      "contrat de location notarié",
      "bail",
      "bail location",
      "bail location notarié",
    ],
    canonical: "/commencer",
    ogImage: "/og-cover-v3.png",
    ogType: "website" as const,
    noIndex: false,
  },

};

export default { generatePageMetadata, pageMetadata, defaultMetadata };
