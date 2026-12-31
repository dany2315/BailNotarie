import { z } from "zod";
import { DESIGNATION_MAX } from "@/lib/utils/designation";
import { isFurnishedBail, maxSecurityDeposit, missingFurniture as missingFurnitureKeys } from "@/lib/rules/dossier-rules";
import { isValidPhoneNumberSafe } from "@/lib/utils/phone-validation";
import { OWNER_PERIODS } from "@/lib/utils/rent-cap";
import { 
  ClientType, 
  ProfilType, 
  FamilyStatus, 
  MatrimonialRegime,
  PropertyStatus,
  BienType,
  BienLegalStatus,
  BailType,
  BailFamille,
  BailStatus,
  DocumentKind
} from "@prisma/client";
import { birthDateIssue } from "@/lib/utils/person-checks";
import "@/lib/zod/locale";
import { SURFACE_INVALID, surfaceIssue } from "@/lib/utils/surface";

// ============================================================================
// SCHÉMAS RÉUTILISABLES - Champs communs
// ============================================================================

// Schéma pour les champs de contact communs (email optionnel par défaut)
const contactFieldsSchema = {
  phone: z.string()
    .optional()
    .refine((val) => !val || isValidPhoneNumberSafe(val), {
      message: "Numéro de téléphone invalide",
    }),
  email: z.string()
    .email("Email invalide")
    .max(100, "L'email est trop long")
    .toLowerCase()
    .trim()
    .optional(),
  fullAddress: z.string()
    .max(500, "L'adresse est trop longue")
    .trim()
    .optional(),
  nationality: z.string()
    .max(100, "La nationalité est trop longue")
    .trim()
    .optional(),
};
const documentMetaSchema = z.object({
  kind: z.nativeEnum(DocumentKind),
  fileKey: z.string(),
  fileName: z.string(),
  mimeType: z.string(),
  size: z.number(),
  label: z.string().optional(),
});

const personFieldsSchema = {
  firstName: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string("Le prénom est requis")
      .min(1, "Le prénom est requis")
      .max(100, "Le prénom est trop long")
      .trim()
  ),
  lastName: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string("Le nom est requis")
      .min(1, "Le nom est requis")
      .max(100, "Le nom est trop long")
      .trim()
  ),
  profession: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string("La profession est requise")
      .min(1, "La profession est requise")
      .max(200, "La profession est trop longue")
      .trim()
  ),
  phone: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string("Le numéro de téléphone est requis")
      .min(1, "Le numéro de téléphone est requis")
      .max(15, "Le numéro de téléphone est trop long")
      .refine((val) => !val || isValidPhoneNumberSafe(val), {
        message: "Numéro de téléphone invalide",
      })
  ),
  email: z.string("L'email est requis")
    .min(1, "L'email est requis")
    .email("Email invalide")
    .max(100, "L'email est trop long")
    .toLowerCase()
    .trim(),
  fullAddress: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string("L'adresse est requise")
      .min(1, "L'adresse est requise")
      .max(500, "L'adresse est trop longue")
      .trim()
  ),
  nationality: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string("La nationalité est requise")
      .min(1, "La nationalité est requise")
      .max(100, "La nationalité est trop longue")
      .trim()
  ),
  familyStatus: z.nativeEnum(FamilyStatus, {
    message: "La situation familiale est requise",
  }),
  matrimonialRegime: z.nativeEnum(MatrimonialRegime).optional(),
  birthPlace: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string("Le lieu de naissance est requis")
      .min(1, "Le lieu de naissance est requis")
      .max(200, "Le lieu de naissance est trop long")
      .trim()
  ),
  birthDate: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return "";
      return String(val);
    },
    z.string("La date de naissance est requise")
      .min(1, "La date de naissance est requise")
      .transform((val) => {
        const date = new Date(val);
        if (isNaN(date.getTime())) {
          throw new z.ZodError([{
            code: z.ZodIssueCode.custom,
            path: ["birthDate"],
            message: "Date de naissance invalide",
          }]);
        }
        return date;
      })
      .superRefine((val, ctx) => {
        const issue = birthDateIssue(val as any);
        if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue });
      })
  ),
  isPrimary: z.boolean().optional(),
  documents: z.array(documentMetaSchema).optional(),
};

const personsArraySchema = z.preprocess(
  (val) => {
    if (typeof val === "string") {
      try {
        return JSON.parse(val);
      } catch (error) {
        return [];
      }
    }
    return val;
  },
  z.array(z.object(personFieldsSchema)).optional()
);

/**
 * Personnes d'un client créé par l'équipe (« Nouveau client complet ») : seuls le nom, le prénom et l'e-mail sont
 * exigés ; le client complète le reste dans son formulaire (décision de l'utilisateur du 17/11/2026, M14).
 * Les formulaires du propriétaire et du locataire gardent leurs exigences (personsArraySchema).
 */
const teamPersonsArraySchema = z.preprocess(
  (val) => {
    if (typeof val === "string") {
      try {
        return JSON.parse(val);
      } catch (error) {
        return [];
      }
    }
    return val;
  },
  z
    .array(
      z.object(personFieldsSchema).partial().extend({
        firstName: personFieldsSchema.firstName,
        lastName: personFieldsSchema.lastName,
      }),
    )
    .optional()
);

// Schéma pour les champs de contact avec email requis
const contactFieldsSchemaWithRequiredEmail = {
  phone: z.string()
    .optional()
    .refine((val) => !val || isValidPhoneNumberSafe(val), {
      message: "Numéro de téléphone invalide",
    }),
  email: z.string("L'email est requis")
    .min(1, "L'email est requis")
    .email("Email invalide")
    .max(100, "L'email est trop long")
    .toLowerCase()
    .trim(),
  fullAddress: z.string()
    .max(500, "L'adresse est trop longue")
    .trim()
    .optional(),
  nationality: z.string()
    .max(100, "La nationalité est trop longue")
    .trim()
    .optional(),
};

// Schéma pour les champs de personne physique
const physicalPersonFieldsSchema = {
  firstName: z.string()
    .max(100, "Le prénom est trop long")
    .trim().optional(),
  lastName: z.string()
    .max(100, "Le nom est trop long")
    .trim().optional(),
  profession: z.string()
    .max(200, "La profession est trop longue")
    .trim()
    .optional(),
  familyStatus: z.nativeEnum(FamilyStatus).optional(),
  matrimonialRegime: z.nativeEnum(MatrimonialRegime).optional(),
  birthPlace: z.string()
    .max(200, "Le lieu de naissance est trop long")
    .trim()
    .optional(),
  birthDate: z.string()
    .optional()
    .transform((val) => {
      if (!val) return undefined;
      const date = new Date(val);
      if (isNaN(date.getTime())) return undefined;
      return date;
    })
    .superRefine((val, ctx) => {
        const issue = birthDateIssue(val as any);
        if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue });
      }),
};

// Schéma pour les champs de personne morale
const legalPersonFieldsSchema = {
  legalName: z.string("La raison sociale est requise")
    .min(1, "La raison sociale est requise")
    .max(200, "La raison sociale est trop longue")
    .trim(),
  registration: z.string()
    .max(50, "Le numéro d'enregistrement est trop long")
    .trim()
    .optional(),
};

// Schéma pour les données du bien
const propertyFieldsSchema = {
  // Catégorie du logement pour l'encadrement des loyers. Facultatives ici (anciens dossiers) :
  // le formulaire les exige pour un bail d'habitation.
  propertyMainRooms: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : Number(val)),
    z.number().int().min(1, "Nombre de pièces invalide").max(4, "Nombre de pièces invalide").optional()
  ),
  propertyConstructionPeriod: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.enum(OWNER_PERIODS, { message: "Époque de construction invalide" }).optional()
  ),
  // Classe énergétique (facultative ici, exigée par le formulaire pour un bail d'habitation).
  propertyDpeClass: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.enum(["A", "B", "C", "D", "E", "F", "G"], { message: "Classe énergétique invalide" }).optional()
  ),
  // Relocation en zone tendue et complément de loyer (réponses du contrôle du loyer).
  rentRules: z.record(z.string(), z.any()).optional(),
  // Copropriété : syndic. Lotissement : créé il y a plus de 10 ans (YES | NO | UNKNOWN).
  // Facultatifs ici (anciens dossiers) : le formulaire les exige selon le régime juridique.
  propertySyndicName: z.string().max(200).trim().optional(),
  // Même contrôle que les autres adresses et numéros (m5).
  propertySyndicEmail: z.string().max(200).trim().optional()
    .refine((val) => !val || z.string().email().safeParse(val).success, "E-mail du syndic invalide"),
  propertySyndicPhone: z.string().max(30).trim().optional()
    .refine((val) => !val || isValidPhoneNumberSafe(val), "Numéro de téléphone du syndic invalide"),
  propertySubdivisionOver10Years: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.enum(["YES", "NO", "UNKNOWN"]).optional()
  ),
  // Désignation du titre de propriété : à jour ou non, et ce qui a changé (exigé par le formulaire).
  propertyDesignationUpToDate: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.enum(["YES", "NO"]).optional()
  ),
  propertyDesignationChanges: z.string().max(DESIGNATION_MAX, "Texte trop long").trim().optional(),
  // Installations du logement (ou permis du local) : disent quels diagnostics sont exigés (yes | no).
  // Facultatives ici (anciens dossiers) : le formulaire les exige (lib/utils/installations.ts).
  propertyElectricityOver15Years: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val === true ? "yes" : val === false ? "no" : val),
    z.enum(["yes", "no"]).optional()
  ),
  propertyHasGas: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val === true ? "yes" : val === false ? "no" : val),
    z.enum(["yes", "no"]).optional()
  ),
  propertyGasOver15Years: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val === true ? "yes" : val === false ? "no" : val),
    z.enum(["yes", "no"]).optional()
  ),
  propertyBuiltBefore1949: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val === true ? "yes" : val === false ? "no" : val),
    z.enum(["yes", "no"]).optional()
  ),
  propertyPermitBefore1997: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val === true ? "yes" : val === false ? "no" : val),
    z.enum(["yes", "no"]).optional()
  ),
  // Bail commercial : centre commercial ou ensemble immobilier (yes | no), dépendances, conditions
  // du bail (réponses du formulaire, nettoyées par commercialTermsFromForm avant l'enregistrement).
  propertyInShoppingCenter: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val === true ? "yes" : val === false ? "no" : val),
    // no | shopping_center | estate_complex (yes : ancienne réponse, centre commercial)
    z.enum(["yes", "no", "shopping_center", "estate_complex"]).optional()
  ).optional(),
  propertyOutbuildings: z.string().max(1000).trim().optional(),
  commercial: z.record(z.string(), z.any()).optional(),
  propertyLabel: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string()
      .max(200, "Le libellé est trop long")
      .trim()
      .optional()
  ),

  propertyFullAddress: z
    .string()
    .trim()
    .min(1, "L'adresse du bien est requise")
    .max(500, "L'adresse est trop longue"),

  propertySurfaceM2: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return "";
      return String(val);
    },
    z.string("La surface est requise")
      .min(1, "La surface est requise")
      .refine((val) => {
        const num = parseFloat(val);
        return !isNaN(num) && num > 0;
      }, {
        message: "La surface doit être supérieure à 0 m².",
      })
      .transform((val) => parseFloat(val))
  ),

  propertyType: z.preprocess(
    (val) => {
      if (val === "" || val === undefined || val === null) return undefined;
      return val;
    },
    z.union([
      z.nativeEnum(BienType),
      z.undefined(),
    ]).refine((val) => val !== undefined, {
      message: "Le type de bien est requis",
    })
  ),

  propertyLegalStatus: z.preprocess(
    (val) => {
      if (val === "" || val === undefined || val === null) return undefined;
      return val;
    },
    z.union([
      z.nativeEnum(BienLegalStatus),
      z.undefined(),
    ]).refine((val) => val !== undefined, {
      message: "Le statut légal est requis",
    })
  ),

  propertyStatus: z
    .nativeEnum(PropertyStatus)
    .default(PropertyStatus.NON_LOUER),

  // Données géographiques enrichies (optionnelles)
  propertyHousenumber: z.string().max(20).trim().optional(),
  propertyStreet: z.string().max(200).trim().optional(),
  propertyCity: z.string().max(200).trim().optional(),
  propertyPostalCode: z.string().max(10).trim().optional(),
  propertyDistrict: z.string().max(100).trim().optional(),
  propertyInseeCode: z.string().max(10).trim().optional(),
  propertyDepartment: z.string().max(100).trim().optional(),
  propertyRegion: z.string().max(100).trim().optional(),
  propertyLatitude: z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === "") return undefined;
      // Convertir les nombres en chaînes pour la validation
      return typeof val === "number" ? String(val) : val;
    },
    z.string().optional().transform((val) => {
      if (!val) return null;
      const num = parseFloat(val);
      if (isNaN(num)) return null;
      return num;
    })
  ),
  propertyLongitude: z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === "") return undefined;
      // Convertir les nombres en chaînes pour la validation
      return typeof val === "number" ? String(val) : val;
    },
    z.string().optional().transform((val) => {
      if (!val) return null;
      const num = parseFloat(val);
      if (isNaN(num)) return null;
      return num;
    })
  ),
  propertyIsTightZone: z.boolean().optional(),
  propertyHasRentControl: z.boolean().optional(),

  // Mobilier obligatoire pour location meublée
  hasLiterie: z.boolean().default(false),           // Literie avec couette ou couverture
  hasRideaux: z.boolean().default(false),           // Volets ou rideaux dans les chambres
  hasPlaquesCuisson: z.boolean().default(false),    // Plaques de cuisson
  hasFour: z.boolean().default(false),              // Four ou four à micro-onde
  hasRefrigerateur: z.boolean().default(false),     // Réfrigérateur
  hasCongelateur: z.boolean().default(false),       // Congélateur ou compartiment à congélation
  hasVaisselle: z.boolean().default(false),         // Vaisselle en nombre suffisant
  hasUstensilesCuisine: z.boolean().default(false), // Ustensiles de cuisine
  hasTable: z.boolean().default(false),             // Table
  hasSieges: z.boolean().default(false),            // Sièges
  hasEtageresRangement: z.boolean().default(false), // Étagères de rangement
  hasLuminaires: z.boolean().default(false),        // Luminaires
  hasMaterielEntretien: z.boolean().default(false), // Matériel d'entretien ménager
};

// Schéma pour les données du bail
const bailFieldsSchema = {
  bailType: z.nativeEnum(BailType)
    .default(BailType.BAIL_NU_3_ANS),
  bailFamily: z.nativeEnum(BailFamille)
    .default(BailFamille.HABITATION),
  bailRentAmount: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return "";
      return String(val);
    },
    z.string("Le montant du loyer est requis")
      .min(1, "Le montant du loyer est requis")
      .refine((val) => {
        const num = parseInt(val, 10);
        return !isNaN(num) && num > 0;
      }, {
        message: "Le montant du loyer doit être un nombre entier supérieur à 0",
      })
      .transform((val) => parseInt(val, 10))
  ),
  bailMonthlyCharges: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return "";
      return String(val);
    },
    z.string("Les charges mensuelles sont requises")
      .min(1, "Les charges mensuelles sont requises")
      .refine((val) => {
        const num = parseInt(val, 10);
        return !isNaN(num) && num >= 0;
      }, {
        message: "Les charges mensuelles doivent être un nombre entier positif ou zéro",
      })
      .transform((val) => parseInt(val, 10))
  ),
  bailSecurityDeposit: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return "";
      return String(val);
    },
    z.string("Le dépôt de garantie est requis")
      .min(1, "Le dépôt de garantie est requis")
      .refine((val) => {
        const num = parseInt(val, 10);
        return !isNaN(num) && num >= 0;
      }, {
        message: "Le dépôt de garantie doit être un nombre entier positif ou zéro",
      })
      .transform((val) => parseInt(val, 10))
  ),
  // Date de prise d'effet et jour de paiement : demandés une fois le locataire connu. Sans locataire, ils
  // restent vides (le contrôle « exigés avec un locataire » est dans le schéma du formulaire, plus bas, et
  // refait par le serveur).
  bailEffectiveDate: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return undefined;
      return String(val);
    },
    z.string()
      .optional()
      .transform((val) => {
        if (!val) return undefined;
        const date = new Date(val);
        if (isNaN(date.getTime())) {
          throw new z.ZodError([{
            code: z.ZodIssueCode.custom,
            path: ["bailEffectiveDate"],
            message: "Date de début invalide",
          }]);
        }
        return date;
      })
  ),
  bailEndDate: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return undefined;
      return String(val);
    },
    z.string()
      .optional()
      .transform((val) => {
        if (!val || val === "") return undefined;
        const date = new Date(val);
        if (isNaN(date.getTime())) return undefined;
        return date;
      })
  ),
  // Frais de notaire partagés avec le locataire (habitation, exigé par le formulaire).
  bailNotaryFeesShared: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.enum(["yes", "no"]).optional()
  ),
  bailPaymentDay: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return undefined;
      return String(val);
    },
    z.string()
      .optional()
      .refine((val) => {
        if (!val) return true;
        const num = parseInt(val);
        return /^\d{1,2}$/.test(val.trim()) && num >= 1 && num <= 28;
      }, {
        message: "Le jour de paiement doit être compris entre 1 et 28.",
      })
      .transform((val) => {
        if (!val) return undefined;
        const num = parseInt(val);
        return num;
      })
  ),
};

// Schéma pour les pièces jointes
const documentFieldsSchema = {
  // Pièces jointes - Client (personne morale)
  kbis: z.any().optional(),
  statutes: z.any().optional(),
  
  // Pièces jointes - Client (personne physique)
  idIdentity: z.any().optional(),
  contratDeMariage: z.any().optional(),
  contratDePacs: z.any().optional(),
  
  // Pièces jointes - Bien (propriétaire uniquement)
  diagnostics: z.any().optional(),
  reglementCopropriete: z.any().optional(),
  cahierChargeLotissement: z.any().optional(),

  // Pièces jointes - Titre de propriété
  titleDeed: z.any().optional(),
};

// ============================================================================
// SCHÉMAS DE CRÉATION DE CLIENT
// ============================================================================

// Schéma pour création basique de client (email uniquement)
export const createBasicClientSchema = z.object({
  email: z.string("L'email est requis")
    .min(1, "L'email est requis")
    .email("Email invalide")
    .max(100, "L'email est trop long")
    .toLowerCase()
    .trim(),
  profilType: z.literal(ProfilType.PROPRIETAIRE),
});

// Schéma pour client personne physique PROPRIETAIRE complet
export const createOwnerPhysicalClientSchema = z.object({
  type: z.literal(ClientType.PERSONNE_PHYSIQUE),
  profilType: z.literal(ProfilType.PROPRIETAIRE).default(ProfilType.PROPRIETAIRE),
  ...physicalPersonFieldsSchema,
  ...contactFieldsSchemaWithRequiredEmail,
  persons: teamPersonsArraySchema,
});

// Schéma pour client personne morale PROPRIETAIRE complet
export const createOwnerLegalClientSchema = z.object({
  type: z.literal(ClientType.PERSONNE_MORALE),
  profilType: z.literal(ProfilType.PROPRIETAIRE),
  ...legalPersonFieldsSchema,
  ...contactFieldsSchemaWithRequiredEmail,
  persons: teamPersonsArraySchema,
});

// Schéma pour client LOCATAIRE (minimum requis)
export const createTenantBasicClientSchema = z.object({
  type: z.literal(ClientType.PERSONNE_PHYSIQUE),
  profilType: z.literal(ProfilType.LOCATAIRE),
  firstName: z.string("Le prénom est requis")
    .min(1, "Le prénom est requis")
    .max(100, "Le prénom est trop long")
    .trim(),
  lastName: z.string("Le nom est requis")
    .min(1, "Le nom est requis")
    .max(100, "Le nom est trop long")
    .trim(),
  email: z.string("L'email est requis")
    .min(1, "L'email est requis")
    .email("Email invalide")
    .max(100, "L'email est trop long")
    .toLowerCase()
    .trim(),
  phone: z.string()
    .optional()
    .refine((val) => !val || isValidPhoneNumberSafe(val), {
      message: "Numéro de téléphone invalide",
    }),
});

// ============================================================================
// SCHÉMAS DE FORMULAIRES (INTAKE)
// ============================================================================

// Schéma pour formulaire propriétaire (avec données du bien)
export const ownerFormSchema = z
  .object({
    // Données client propriétaire
    clientId: z.string().cuid("ID client invalide"),
    type: z.nativeEnum(ClientType),

    // 🌟 SEULS CHAMPS "IDENTITÉ" EN RACINE → email + téléphone
    // Le téléphone peut venir de persons[0].phone pour PERSONNE_PHYSIQUE
    phone: z.preprocess(
      (val) =>
        val === "" || val === null || val === undefined ? undefined : val,
      z
        .string()
        .max(15, "Le numéro de téléphone est trop long")
        .refine((val) => !val || isValidPhoneNumberSafe(val), {
          message: "Numéro de téléphone invalide",
        })
        .optional()
    ),
    email: z.string("L'email est requis")
      .min(1, "L'email est requis")
      .email("Email invalide")
      .max(100, "L'email est trop long")
      .toLowerCase()
      .trim(), // Email requis et non modifiable

    // Données du bien
    ...propertyFieldsSchema,

    // Données du bail
    ...bailFieldsSchema,

    clientDocuments: z.array(documentMetaSchema).optional(),
    propertyDocuments: z.array(documentMetaSchema).optional(),
    bailDocuments: z.array(documentMetaSchema).optional(),

    // Données du locataire (email uniquement)
    tenantEmail: z.preprocess(
      (val) =>
        val === "" || val === null || val === undefined ? undefined : val,
      z
        .string()
        .email("Email du locataire invalide")
        .max(100, "L'email est trop long")
        .toLowerCase()
        .trim()
        .optional()
    ),

    // Pièces jointes
    ...documentFieldsSchema,

    // Bloc entreprise (pour PERSONNE_MORALE)
    entreprise: z
      .object({
        legalName: z
          .string("La raison sociale est requise")
          .min(1, "La raison sociale est requise")
          .max(200, "La raison sociale est trop longue")
          .trim(),
        // Bail commercial : représentant légal et immatriculation (facultatifs ici)
        representativeName: z.string().max(200).trim().optional(),
        representativeRole: z.string().max(200).trim().optional(),
        isRegistered: z.preprocess(
          (val) => (val === "yes" ? true : val === "no" ? false : val === "" || val === null ? undefined : val),
          z.boolean().optional()
        ).optional(),
        registration: z
          .string("Le numéro d'enregistrement est requis")
          .min(1, "Le numéro d'enregistrement est requis")
          .max(50, "Le numéro d'enregistrement est trop long")
          .trim(),
        // Société confirmée au registre : le serveur relit lui-même les données (SIREN/SIRET)
        registryConfirmed: z.boolean().optional(),
        name: z
          .string("Le nom commercial est requis")
          .min(1, "Le nom commercial est requis")
          .max(200, "Le nom commercial est trop long")
          .trim(),
        email: z.string("L'email est requis")
          .min(1, "L'email est requis")
          .email("Email invalide")
          .max(100, "L'email est trop long")
          .toLowerCase()
          .trim(),
        phone: z
          .string("Le numéro de téléphone est requis")
          .min(1, "Le numéro de téléphone est requis")
          .max(15, "Le numéro de téléphone est trop long")
          .trim(),
        fullAddress: z
          .string("L'adresse est requise")
          .min(1, "L'adresse est requise")
          .max(500, "L'adresse est trop longue")
          .trim(),
      })
      .optional(),
    documents: z.array(documentMetaSchema).optional(),

    // Personnes (personne principale + autres)
    // 👉 Contient TOUTES les infos perso (nom, prénom, naissance, etc.)
    persons: personsArraySchema,
  })
  .superRefine((data, ctx) => {
    // ------------------------------------------------------------------
    // LOCATAIRE INDIQUÉ → date de prise d'effet et jour de paiement exigés
    // (sans locataire, le formulaire se termine sans ces deux valeurs)
    // ------------------------------------------------------------------
    if (data.tenantEmail) {
      if (!data.bailEffectiveDate) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["bailEffectiveDate"], message: "La date de prise d'effet est requise" });
      }
      if (!data.bailPaymentDay) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["bailPaymentDay"], message: "Le jour de paiement est requis" });
      }
    }

    // ------------------------------------------------------------------
    // PERSONNE PHYSIQUE → tout doit venir de persons[]
    // ------------------------------------------------------------------
    if (data.type === ClientType.PERSONNE_PHYSIQUE) {
      if (!data.persons || data.persons.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["persons"],
          message: "Au moins une personne est requise",
        });
        return;
      }

      const isEmpty = (val: unknown) =>
        val === undefined ||
        val === null ||
        (typeof val === "string" && val.trim() === "");

      data.persons.forEach((person, index) => {
        const basePath: (string | number)[] = ["persons", index];

        if (isEmpty(person.firstName)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "firstName"],
            message: "Le prénom est requis",
          });
        }

        if (isEmpty(person.lastName)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "lastName"],
            message: "Le nom est requis",
          });
        }

        if (isEmpty(person.email)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "email"],
            message: "L'email est requis",
          });
        }

        if (isEmpty(person.phone)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "phone"],
            message: "Le téléphone est requis",
          });
        }

        if (isEmpty(person.fullAddress)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "fullAddress"],
            message: "L'adresse est requise",
          });
        }

        if (isEmpty(person.profession)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "profession"],
            message: "La profession est requise",
          });
        }

        if (isEmpty(person.nationality)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "nationality"],
            message: "La nationalité est requise",
          });
        }

        if (!person.familyStatus) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "familyStatus"],
            message: "La situation familiale est requise",
          });
        }

        if (isEmpty(person.birthPlace)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "birthPlace"],
            message: "Le lieu de naissance est requis",
          });
        }

        if (!person.birthDate) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "birthDate"],
            message: "La date de naissance est requise",
          });
        }

        // Régime matrimonial requis uniquement si statut familial = MARIE
        if (
          person.familyStatus === FamilyStatus.MARIE &&
          !person.matrimonialRegime
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "matrimonialRegime"],
            message:
              "Le régime matrimonial est requis lorsque le statut familial est marié",
          });
        }
      });
      
      // Vérifier que le téléphone est présent (soit au niveau racine, soit dans persons[0])
      const primaryPerson = data.persons[0];
      const hasPhoneAtRoot = data.phone && data.phone.trim() !== "";
      const hasPhoneInPerson = primaryPerson?.phone && primaryPerson.phone.trim() !== "";
      
      if (!hasPhoneAtRoot && !hasPhoneInPerson) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["phone"],
          message: "Le numéro de téléphone est requis",
        });
      }
    }

    // ------------------------------------------------------------------
    // PERSONNE MORALE → tout doit venir de entreprise
    // ------------------------------------------------------------------
    if (data.type === ClientType.PERSONNE_MORALE) {
      if (!data.entreprise) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["entreprise"],
          message: "Les informations de l'entreprise sont requises",
        });
      }
    }

    // ------------------------------------------------------------------
    // VALIDATION MOBILIER POUR BAIL MEUBLÉ
    // Si un bail meublé est sélectionné, tous les équipements doivent être présents
    // ------------------------------------------------------------------
    // Règles du meublé et du dépôt de garantie : lib/rules/dossier-rules.ts
    const isMeubleBail = isFurnishedBail(data.bailType);
    const missingFurniture = missingFurnitureKeys(data as Record<string, unknown>, data.bailType);
    if (missingFurniture.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["bailType"],
        message: "Pour un bail meublé, tous les équipements obligatoires doivent être présents dans le bien. Veuillez cocher tous les équipements requis.",
      });
      
      // Ajouter aussi une erreur sur chaque champ manquant pour guider l'utilisateur
      missingFurniture.forEach((field) => {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [field],
          message: "Cet équipement est requis pour un bail meublé",
        });
      });
    }

    // ------------------------------------------------------------------
    // VALIDATION DÉPÔT DE GARANTIE
    // Bail meublé → max 2 mois de loyer hors charges
    // Bail nue → max 1 mois de loyer hors charges
    // ------------------------------------------------------------------
    const rentAmount = typeof data.bailRentAmount === 'number' 
      ? data.bailRentAmount 
      : parseInt(String(data.bailRentAmount) || '0', 10);
    const securityDeposit = typeof data.bailSecurityDeposit === 'number'
      ? data.bailSecurityDeposit
      : parseInt(String(data.bailSecurityDeposit) || '0', 10);
    
    // Bail commercial : pas de plafond légal du dépôt de garantie
    const maxDeposit = maxSecurityDeposit({ bailFamily: data.bailFamily, bailType: data.bailType, rentAmount });
    if (maxDeposit !== null && securityDeposit > 0) {
      if (securityDeposit > maxDeposit) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["bailSecurityDeposit"],
          message: `Le dépôt de garantie ne peut pas dépasser ${isMeubleBail ? '2' : '1'} mois de loyer hors charges (max ${maxDeposit.toLocaleString('fr-FR')} €)`,
        });
      }
    }
  });


// Schéma pour formulaire locataire complet (tous les champs requis)
// Utilise la même structure que ownerFormSchema avec persons/entreprise
export const tenantFormSchema = z
  .object({
    // Données client locataire
    clientId: z.string().cuid("ID client invalide"),
    type: z.nativeEnum(ClientType),

    // 🌟 SEULS CHAMPS "IDENTITÉ" EN RACINE → email + téléphone
    // Le téléphone peut venir de persons[0].phone pour PERSONNE_PHYSIQUE
    phone: z.preprocess(
      (val) =>
        val === "" || val === null || val === undefined ? undefined : val,
      z
        .string()
        .max(15, "Le numéro de téléphone est trop long")
        .refine((val) => !val || isValidPhoneNumberSafe(val), {
          message: "Numéro de téléphone invalide",
        })
        .optional()
    ),
    email: z.string("L'email est requis")
      .min(1, "L'email est requis")
      .email("Email invalide")
      .max(100, "L'email est trop long")
      .toLowerCase()
      .trim(), // Email requis et non modifiable

    // Documents du client (assurance, RIB)
    clientDocuments: z.array(documentMetaSchema).optional(),

    // Bloc entreprise (pour PERSONNE_MORALE)
    entreprise: z
      .object({
        legalName: z
          .string("La raison sociale est requise")
          .min(1, "La raison sociale est requise")
          .max(200, "La raison sociale est trop longue")
          .trim(),
        // Bail commercial : représentant légal et immatriculation (facultatifs ici)
        representativeName: z.string().max(200).trim().optional(),
        representativeRole: z.string().max(200).trim().optional(),
        isRegistered: z.preprocess(
          (val) => (val === "yes" ? true : val === "no" ? false : val === "" || val === null ? undefined : val),
          z.boolean().optional()
        ).optional(),
        registration: z
          .string()
          .max(50, "Le numéro d'enregistrement est trop long")
          .trim(),
        // Société confirmée au registre : le serveur relit lui-même les données (SIREN/SIRET)
        registryConfirmed: z.boolean().optional(),
        // Nom commercial : jamais demandé au locataire ; repris de la raison sociale s'il est vide (plus bas)
        name: z
          .string()
          .max(200, "Le nom commercial est trop long")
          .trim()
          .optional(),
        email: z.string("L'email est requis")
          .min(1, "L'email est requis")
          .email("Email invalide")
          .max(100, "L'email est trop long")
          .toLowerCase()
          .trim(),
        phone: z
          .string("Le numéro de téléphone est requis")
          .min(1, "Le numéro de téléphone est requis")
          .max(15, "Le numéro de téléphone est trop long")
          .trim(),
        fullAddress: z
          .string("L'adresse est requise")
          .min(1, "L'adresse est requise")
          .max(500, "L'adresse est trop longue")
          .trim(),
        // Plus demandée à une société (gardée facultative pour les anciens formulaires)
        nationality: z
          .string()
          .max(100, "La nationalité est trop longue")
          .trim()
          .optional(),
      })
      .transform((e) => ({ ...e, name: e.name || e.legalName }))
      .optional(),
    documents: z.array(documentMetaSchema).optional(),
    // Le locataire a confirmé le loyer, les charges et la date d'entrée
    tenantConfirmedTerms: z.boolean().optional(),

    // Personnes (personne principale + autres)
    // 👉 Contient TOUTES les infos perso (nom, prénom, naissance, etc.)
    persons: personsArraySchema,
  })
  .superRefine((data, ctx) => {
    // ------------------------------------------------------------------
    // PERSONNE PHYSIQUE → tout doit venir de persons[]
    // ------------------------------------------------------------------
    if (data.type === ClientType.PERSONNE_PHYSIQUE) {
      if (!data.persons || data.persons.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["persons"],
          message: "Au moins une personne est requise",
        });
        return;
      }

      const isEmpty = (val: unknown) =>
        val === undefined ||
        val === null ||
        (typeof val === "string" && val.trim() === "");

      data.persons.forEach((person, index) => {
        const basePath: (string | number)[] = ["persons", index];

        if (isEmpty(person.firstName)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "firstName"],
            message: "Le prénom est requis",
          });
        }

        if (isEmpty(person.lastName)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "lastName"],
            message: "Le nom est requis",
          });
        }

        if (isEmpty(person.email)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "email"],
            message: "L'email est requis",
          });
        }

        if (isEmpty(person.phone)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "phone"],
            message: "Le téléphone est requis",
          });
        }

        if (isEmpty(person.fullAddress)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "fullAddress"],
            message: "L'adresse est requise",
          });
        }

        if (isEmpty(person.profession)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "profession"],
            message: "La profession est requise",
          });
        }

        if (isEmpty(person.nationality)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "nationality"],
            message: "La nationalité est requise",
          });
        }

        if (!person.familyStatus) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "familyStatus"],
            message: "La situation familiale est requise",
          });
        }

        if (isEmpty(person.birthPlace)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "birthPlace"],
            message: "Le lieu de naissance est requis",
          });
        }

        if (!person.birthDate) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "birthDate"],
            message: "La date de naissance est requise",
          });
        }

        // Régime matrimonial requis uniquement si statut familial = MARIE
        if (
          person.familyStatus === FamilyStatus.MARIE &&
          !person.matrimonialRegime
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...basePath, "matrimonialRegime"],
            message:
              "Le régime matrimonial est requis lorsque le statut familial est marié",
          });
        }
      });
      
      // Vérifier que le téléphone est présent (soit au niveau racine, soit dans persons[0])
      const primaryPerson = data.persons[0];
      const hasPhoneAtRoot = data.phone && data.phone.trim() !== "";
      const hasPhoneInPerson = primaryPerson?.phone && primaryPerson.phone.trim() !== "";
      
      if (!hasPhoneAtRoot && !hasPhoneInPerson) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["phone"],
          message: "Le numéro de téléphone est requis",
        });
      }
    }

    // ------------------------------------------------------------------
    // PERSONNE MORALE → tout doit venir de entreprise
    // ------------------------------------------------------------------
    if (data.type === ClientType.PERSONNE_MORALE) {
      if (!data.entreprise) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["entreprise"],
          message: "Les informations de l'entreprise sont requises",
        });
      } else if (data.entreprise.isRegistered !== false && !data.entreprise.registration) {
        // Société en cours de création (bail commercial) : pas encore de SIREN
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["entreprise", "registration"],
          message: "Le numéro d'enregistrement est requis",
        });
      }
    }
  });

// ============================================================================
// SCHÉMAS DE CRÉATION COMPLÈTE AVEC BIEN ET BAIL
// ============================================================================

// Schéma pour création complète de client avec bien, bail et locataire (personne physique)
export const createFullOwnerPhysicalClientWithPropertySchema = createOwnerPhysicalClientSchema.extend({

  email: z.string("L'email est requis")
    .min(1, "L'email est requis")
    .email("Email invalide")
    .max(100, "L'email est trop long")
    .toLowerCase()
    .trim(),
  // Données du bien
  propertyLabel: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string()
      .max(200, "Le libellé est trop long")
      .trim()
      .optional()
  ),

  propertyFullAddress: z
    .string()
    .trim()
    .min(1, "L'adresse du bien est requise")
    .max(500, "L'adresse est trop longue"),


  propertySurfaceM2: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return "";
      return String(val);
    },
    z.string()
    .optional()
    .refine((val) => !surfaceIssue(val), SURFACE_INVALID)
  ),

  propertyType: z.preprocess(
    (val) => {
      if (val === "" || val === undefined || val === null) return undefined;
      return val;
    },
    z.union([
      z.nativeEnum(BienType),
      z.undefined(),
    ]).refine((val) => val !== undefined, {
      message: "Le type de bien est requis",
    })
    .optional()
  ),

  propertyLegalStatus: z.preprocess(
    (val) => {
      if (val === "" || val === undefined || val === null) return undefined;
      return val;
    },
    z.union([
      z.nativeEnum(BienLegalStatus),
      z.undefined(),
    ]).refine((val) => val !== undefined, {
      message: "Le statut légal est requis",
    })
    .optional()
  ),

  propertyStatus: z
    .nativeEnum(PropertyStatus)
    .default(PropertyStatus.NON_LOUER),

  // Mobilier obligatoire pour location meublée
  hasLiterie: z.boolean().default(false),
  hasRideaux: z.boolean().default(false),
  hasPlaquesCuisson: z.boolean().default(false),
  hasFour: z.boolean().default(false),
  hasRefrigerateur: z.boolean().default(false),
  hasCongelateur: z.boolean().default(false),
  hasVaisselle: z.boolean().default(false),
  hasUstensilesCuisine: z.boolean().default(false),
  hasTable: z.boolean().default(false),
  hasSieges: z.boolean().default(false),
  hasEtageresRangement: z.boolean().default(false),
  hasLuminaires: z.boolean().default(false),
  hasMaterielEntretien: z.boolean().default(false),
  
  // Données du bail
  bailType: z.nativeEnum(BailType)
    .default(BailType.BAIL_NU_3_ANS),
  bailFamily: z.nativeEnum(BailFamille)
    .default(BailFamille.HABITATION),
  bailRentAmount: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return "";
      return String(val);
    },
    z.string()
      .transform((val) => parseInt(val, 10))
      .optional()
  ),
  bailMonthlyCharges: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return "";
      return String(val);
    },
    z.string()
      .refine((val) => {
        const num = parseFloat(val);
        return !isNaN(num) && num >= 0;
      }, {
        message: "Les charges mensuelles doivent être un nombre positif ou zéro",
      })
      .transform((val) => parseInt(val, 10))
      .optional()
  ),
  bailSecurityDeposit: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return "";
      return String(val);
    },
    z.string()
      .refine((val) => {
        const num = parseFloat(val);
        return !isNaN(num) && num >= 0;
      }, {
        message: "Le dépôt de garantie doit être un nombre positif ou zéro",
      })
      .transform((val) => parseInt(val, 10))
      .optional()
  ),
  bailEffectiveDate: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return undefined;
      return String(val);
    },
    z.string()
      .optional()
      .transform((val) => {
        if (!val || val === "") return undefined;
        const date = new Date(val);
        if (isNaN(date.getTime())) return undefined;
        return date;
      })
      .optional()
  ),
  bailEndDate: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return undefined;
      return String(val);
    },
    z.string()
      .optional()
      .transform((val) => {
        if (!val || val === "") return undefined;
        const date = new Date(val);
        if (isNaN(date.getTime())) return undefined;
        return date;
      })
      .optional()
  ),
  // Frais de notaire partagés avec le locataire (habitation, exigé par le formulaire).
  bailNotaryFeesShared: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.enum(["yes", "no"]).optional()
  ),
  bailPaymentDay: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return "";
      return String(val);
    },
    z.string()
      .refine((val) => !val || (/^\d{1,2}$/.test(val.trim()) && Number(val) >= 1 && Number(val) <= 28), "Le jour de paiement doit être compris entre 1 et 28.")
      .transform((val) => {
        const num = parseInt(val);
        return num;
      })
      .optional()
  ),
  
  // Données du locataire (email uniquement)
  tenantEmail: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string()
      .email("Email du locataire invalide")
      .max(100, "L'email est trop long")
      .toLowerCase()
      .trim()
      .optional()
  ),
  

});

// Schéma pour création complète de client avec bien, bail et locataire (personne morale)
export const createFullOwnerLegalClientWithPropertySchema = createOwnerLegalClientSchema.extend({
  // Données du bien
  ...propertyFieldsSchema,
  
  // Données du bail
  ...bailFieldsSchema,
  
  // Données du locataire (email uniquement)
  tenantEmail: z.string()
    .email("Email du locataire invalide")
    .max(100, "L'email est trop long")
    .toLowerCase()
    .trim()
    .optional(),
  
  // Pièces jointes
  ...documentFieldsSchema,
});

// ============================================================================
// SCHÉMAS COMPOSÉS (DISCRIMINATED UNIONS)
// ============================================================================

// Schéma pour création complète de client (sans formulaire) - version simple (sans bien/bail/locataire)
export const createFullClientSchema = z.discriminatedUnion("type", [
  createOwnerPhysicalClientSchema,
  createOwnerLegalClientSchema,
]);

// Schéma pour création complète de client avec bien, bail et locataire
export const createFullClientWithPropertySchema = z.discriminatedUnion("type", [
  createFullOwnerPhysicalClientWithPropertySchema,
  createFullOwnerLegalClientWithPropertySchema,
]);

// ============================================================================
// SCHÉMA DE MISE À JOUR
// ============================================================================

// Schéma pour une personne dans le formulaire d'édition
const updatePersonSchema = z.object({
  id: z.string().cuid().optional(), // ID existant ou undefined pour nouvelle personne
  firstName: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string()
      .max(100, "Le prénom est trop long")
      .trim()
      .optional()
  ),
  lastName: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string()
      .max(100, "Le nom est trop long")
      .trim()
      .optional()
  ),
  profession: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string()
      .max(200, "La profession est trop longue")
      .trim()
      .optional()
  ),
  phone: z.string()
    .trim()
    .optional()
    .refine((val) => !val || isValidPhoneNumberSafe(val), {
      message: "Numéro de téléphone invalide",
    }),
  email: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string()
      .email("Email invalide")
      .max(100, "L'email est trop long")
      .toLowerCase()
      .trim()
      .optional()
  ),
  fullAddress: z.string()
    .max(500, "L'adresse est trop longue")
    .trim()
    .optional(),
  nationality: z.string()
    .max(100, "La nationalité est trop longue")
    .trim()
    .optional(),
  familyStatus: z.nativeEnum(FamilyStatus).optional(),
  matrimonialRegime: z.preprocess(
    (val) => {
      if (val === "" || val === undefined || val === null) return undefined;
      return val;
    },
    z.nativeEnum(MatrimonialRegime).optional()
  ),
  birthPlace: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string()
      .max(200, "Le lieu de naissance est trop long")
      .trim()
      .optional()
  ),
  birthDate: z.preprocess(
    (val) => {
      if (val === "" || val === null || val === undefined) return undefined;
      return String(val);
    },
    z.string()
      .optional()
      .transform((val) => {
        if (!val || val === "") return undefined;
        const date = new Date(val);
        if (isNaN(date.getTime())) return undefined;
        return date;
      })
      .superRefine((val, ctx) => {
        const issue = birthDateIssue(val as any);
        if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue });
      })
      .optional()
  ),
  isPrimary: z.boolean().optional(),
});

export const updateClientSchema = z.object({
  id: z.string().cuid("ID invalide"),
  type: z.nativeEnum(ClientType).optional(),
  profilType: z.nativeEnum(ProfilType).optional(),
  // Pour PERSONNE_PHYSIQUE : tableau de personnes
  persons: z.array(updatePersonSchema).optional(),
  // Pour PERSONNE_MORALE : données de l'entreprise
  legalName: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string()
      .max(200, "La raison sociale est trop longue")
      .trim()
      .optional()
  ),
  registration: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string()
      .max(50, "Le numéro d'enregistrement est trop long")
      .trim()
      .optional()
  ),
  name: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string()
      .max(200, "Le nom commercial est trop long")
      .trim()
      .optional()
  ),
  // Champs de contact pour entreprise (peuvent être dans l'objet entreprise)
  phone: z.string()
    .trim()
    .optional()
    .refine((val) => !val || isValidPhoneNumberSafe(val), {
      message: "Numéro de téléphone invalide",
    }),
  email: z.string()
    .email("Email invalide")
    .max(100, "L'email est trop long")
    .toLowerCase()
    .trim()
    .optional(),
  fullAddress: z.string()
    .max(500, "L'adresse est trop longue")
    .trim()
    .optional(),
}).superRefine((data, ctx) => {
  // Validation conditionnelle selon le type de client
  if (!data.type) {
    return;
  }

  if (data.type === ClientType.PERSONNE_PHYSIQUE) {
    // Pour personne physique : valider qu'il y a au moins une personne
    if (data.persons && data.persons.length > 0) {
      // Vérifier qu'au moins une personne est marquée comme primaire
      const hasPrimary = data.persons.some(p => p.isPrimary);
      if (!hasPrimary && data.persons.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Au moins une personne doit être marquée comme primaire",
          path: ["persons"],
        });
      }
    }
  } else if (data.type === ClientType.PERSONNE_MORALE) {
    // Pour personne morale : pas de validation supplémentaire
  }
});

// ============================================================================
// TYPES EXPORTÉS
// ============================================================================

export type CreateBasicClientInput = z.infer<typeof createBasicClientSchema>;
export type CreateFullClientInput = z.infer<typeof createFullClientSchema>;
export type CreateFullClientWithPropertyInput = z.infer<typeof createFullClientWithPropertySchema>;
export type CreateTenantBasicClientInput = z.infer<typeof createTenantBasicClientSchema>;
export type OwnerFormInput = z.infer<typeof ownerFormSchema>;
export type TenantFormInput = z.infer<typeof tenantFormSchema>;
export type UpdateClientInput = z.infer<typeof updateClientSchema>;
