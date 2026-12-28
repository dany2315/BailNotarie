"use server";

import { prisma } from "@/lib/prisma";
import { randomBytes } from "crypto";
import { ClientType, ProfilType, BailType, BailFamille, BailStatus, PropertyStatus, NotificationType, Role } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth-helpers";
import { triggerOwnerFormEmail } from "@/lib/inngest/helpers";
import { createNotificationForAllUsers } from "@/lib/utils/notifications";
import { createUserForClient } from "@/lib/utils/user-creation";
import { z } from "zod";
import { checkEmailInput } from "@/lib/email-check";
import { attachNewOwner } from "@/lib/affiliation/referrals";
import { PRO_EMAIL_MESSAGE, isProEmail } from "@/lib/affiliation/session";
import { clearProSignup } from "@/lib/affiliation/signup";

const startOwnerSchema = z.object({
  role: z.literal("PROPRIETAIRE"),
  email: z.string().email("Email invalide"),
  /** Bail choisi sur l'accueil (« Votre bail notarié commercial commence ici ») : prérempli dans le formulaire. */
  bailFamily: z.nativeEnum(BailFamille).optional(),
  /** La personne a vu la correction proposée (« Vouliez-vous dire … ? ») et garde son adresse. */
  confirmed: z.boolean().optional(),
});

const startTenantSchema = z.object({
  role: z.literal("LOCATAIRE"),
  ownerEmail: z.string().email("Email invalide"),
});

export type StartOwnerInput = z.infer<typeof startOwnerSchema>;
export type StartTenantInput = z.infer<typeof startTenantSchema>;

/**
 * Après le code reçu par e-mail : la personne est connectée, sa fiche propriétaire est créée maintenant (jamais
 * avant), avec son formulaire, et l'équipe est prévenue. Sans effet si la fiche existe déjà.
 */
export async function openOwnerFileAfterOtp(data?: {
  bailFamily?: BailFamille | null;
  /** Lien d'un professionnel suivi par la personne (/r/<code>/<jeton>) */
  pro?: { code: string; token?: string | null; via?: string | null } | null;
}) {
  const session = await getCurrentUser();
  if (!session) return { success: false as const, error: "Session expirée : saisissez à nouveau votre adresse e-mail." };
  const user = await prisma.user.findUnique({ where: { id: session.id }, select: { id: true, email: true, role: true, clientId: true, affiliate: { select: { id: true } } } });
  if (!user || user.role !== Role.UTILISATEUR) return { success: false as const, error: "Accès réservé aux propriétaires." };
  // Une adresse e-mail ne sert qu'à un seul espace.
  if (user.affiliate) return { success: false as const, error: PRO_EMAIL_MESSAGE };
  if (user.clientId) return { success: true as const, existing: true as const };

  const email = user.email.toLowerCase().trim();
  const bailFamily = data?.bailFamily === BailFamille.COMMERCIAL || data?.bailFamily === BailFamille.HABITATION ? data.bailFamily : null;

  // Fiche créée entre-temps par l'équipe avec la même adresse : on la rattache au compte.
  const known =
    (await prisma.person.findUnique({ where: { email }, select: { client: { select: { id: true, profilType: true } } } }))?.client ||
    (await prisma.entreprise.findUnique({ where: { email }, select: { client: { select: { id: true, profilType: true } } } }))?.client ||
    null;
  if (known) {
    if (known.profilType === ProfilType.LOCATAIRE) {
      return { success: false as const, error: "Cet e-mail correspond à un compte existant. Veuillez nous contacter pour plus d'informations." };
    }
    await prisma.user.update({ where: { id: user.id }, data: { clientId: known.id } });
    return { success: true as const, existing: true as const };
  }

  let created: { clientId: string; token: string };
  try {
    created = await prisma.$transaction(async (tx) => {
      const client = await tx.client.create({
        data: {
          type: ClientType.PERSONNE_PHYSIQUE,
          profilType: ProfilType.PROPRIETAIRE,
          persons: { create: { email, isPrimary: true } },
        },
      });
      await tx.user.update({ where: { id: user.id }, data: { clientId: client.id, emailVerified: true } });
      const intakeLink = await tx.intakeLink.create({
        data: {
          token: randomBytes(32).toString("hex"),
          target: "OWNER",
          clientId: client.id,
          status: "PENDING",
          bailFamilyPreference: bailFamily,
        },
      });
      return { clientId: client.id, token: intakeLink.token };
    });
  } catch (error: any) {
    // Double appel (deux onglets) : la première ouverture a créé la fiche.
    if (error?.code === "P2002") return { success: true as const, existing: true as const };
    throw error;
  }

  await clearProSignup(email);
  try {
    const pro = data?.pro;
    await attachNewOwner({
      clientId: created.clientId,
      email,
      code: typeof pro?.code === "string" ? pro.code : null,
      token: typeof pro?.token === "string" ? pro.token.slice(0, 40) : null,
      via: typeof pro?.via === "string" ? pro.via : null,
    });
  } catch (error) {
    console.error("[affiliation] propriétaire non rattaché", created.clientId, error);
  }

  try {
    await createNotificationForAllUsers(
      NotificationType.CLIENT_CREATED_FROM_LANDING_PAGE,
      "CLIENT",
      created.clientId,
      null,
      { createdByForm: true, profileType: ProfilType.PROPRIETAIRE }
    );
  } catch (error) {
    console.error("Erreur lors de la création de la notification admin landing page:", error);
  }

  return { success: true as const, existing: false as const, token: created.token };
}

// Créer un intakeLink pour un propriétaire depuis la landing page
// Retourne isExistingClient pour savoir où rediriger après vérification OTP
export async function startAsOwner(data: StartOwnerInput) {
  const validated = startOwnerSchema.parse(data);
  const email = validated.email.toLowerCase().trim();
  
  // Chercher un client via Person.email ou Entreprise.email
  const person = await prisma.person.findUnique({
    where: { email },
    include: { client: true },
  });

  const entreprise = await prisma.entreprise.findUnique({
    where: { email },
    include: { client: true },
  });

  let client = person?.client || entreprise?.client || null;

  // Variable pour savoir si le client existait déjà
  const isExistingClient = !!client;

  console.log(`[startAsOwner] email=${email}, isExistingClient=${isExistingClient}, clientId=${client?.id || "null"}`);

  // Si le client existe mais est un LOCATAIRE, retourner une erreur
  if (client && client.profilType === ProfilType.LOCATAIRE) {
    return {
      success: false,
      alreadyExists: true,
      isTenant: true,
      message: "Cet email correspond à un compte existant. Veuillez nous contacter pour plus d'informations.",
      redirectTo: "/#contact",
      redirectLabel: "Contactez-nous",
    };
  }

  // Adresse inconnue : aucune fiche client n'est créée tant que le code reçu par e-mail n'est pas saisi.
  // Seul le compte de connexion existe (invisible dans l'interface), pour que le code puisse partir ;
  // la fiche, le formulaire et la notification à l'équipe viennent après le code (openOwnerFileAfterOtp).
  if (!isExistingClient) {
    if (await isProEmail(email)) return { success: false, alreadyExists: true, message: PRO_EMAIL_MESSAGE, redirectTo: "/client/login", redirectLabel: "Se connecter" };

    // Adresse inconnue : une faute de frappe ou un domaine sans messagerie se voit avant l'envoi du code, sinon la
    // personne attend un code qui n'arrivera jamais et repart sans que personne le sache.
    const check = await checkEmailInput(email);
    if (check.domain === "no-mail-server") {
      return {
        success: false,
        invalidEmail: true,
        suggestion: check.suggestion,
        message: `Cette adresse ne peut pas recevoir d'e-mails : « ${email.split("@")[1]} » n'a pas de messagerie. Vérifiez-la.`,
      };
    }
    if (check.suggestion && !validated.confirmed) {
      return { success: false, suggestion: check.suggestion, message: `Vouliez-vous dire ${check.suggestion} ?` };
    }

    const existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!existingUser) {
      try {
        await prisma.user.create({
          data: { email, role: Role.UTILISATEUR, emailVerified: false },
        });
      } catch (error: any) {
        // Deux envois simultanés : le compte vient d'être créé, rien d'autre à faire.
        if (error?.code !== "P2002") throw error;
      }
    }
    console.log(`[startAsOwner] Nouvelle adresse : compte de connexion prêt, fiche créée après le code`);
    return { success: true, token: undefined, isExistingClient: false };
  } else {
    // Client existant : s'assurer qu'un User existe pour l'OTP
    try {
      await createUserForClient(client!.id);
    } catch (error) {
      // Le User existe peut-être déjà, on continue
    }

    // Vérifier s'il y a un IntakeLink soumis
    const submittedIntakeLink = await prisma.intakeLink.findFirst({
      where: {
        clientId: client?.id,
        target: "OWNER",
        status: "SUBMITTED",
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    // Client existant avec IntakeLink soumis → on l'authentifie puis redirige vers l'espace client
    if (submittedIntakeLink) {
      console.log(`[startAsOwner] Client existant avec IntakeLink SUBMITTED. isExistingClient=true`);
      return { 
        success: true, 
        isExistingClient: true,
      };
    }

    // Vérifier s'il y a un IntakeLink en cours
    const pendingIntakeLink = await prisma.intakeLink.findFirst({
      where: {
        clientId: client?.id,
        target: "OWNER",
        status: "PENDING",
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    // Formulaire pas encore commencé (aucun bail créé) : le bail choisi sur l'accueil est repris.
    if (pendingIntakeLink && !pendingIntakeLink.bailId && validated.bailFamily && pendingIntakeLink.bailFamilyPreference !== validated.bailFamily) {
      await prisma.intakeLink.update({ where: { id: pendingIntakeLink.id }, data: { bailFamilyPreference: validated.bailFamily } });
    }

    if (pendingIntakeLink && client) {
      // Client existant avec formulaire en cours → redirige vers l'espace client
      // Le lien n'est jamais renvoyé ici : saisir l'e-mail d'un autre ne doit pas ouvrir son dossier.
      // Après le code reçu par e-mail, le propriétaire le retrouve dans son espace client.
      console.log(`[startAsOwner] Client existant avec IntakeLink PENDING. isExistingClient=true`);
      return {
        success: true,
        isExistingClient: true,
      };
    }

    // Client existant sans IntakeLink → on l'authentifie et redirige vers l'espace client
    console.log(`[startAsOwner] Client existant sans IntakeLink. isExistingClient=true`);
    return { 
      success: true, 
      isExistingClient: true,
    };
  }  
}

// Créer les intakeLinks pour un locataire et envoyer un email au propriétaire
export async function startAsTenant(data: StartTenantInput) {
  const validated = startTenantSchema.parse(data);
  const { ownerEmail } = validated;


  // Chercher le client PROPRIETAIRE via Person.email ou Entreprise.email
  const normalizedOwnerEmail = ownerEmail.toLowerCase().trim();
  const ownerPerson = await prisma.person.findUnique({
    where: { email: normalizedOwnerEmail },
    include: { client: true },
  });

  const ownerEntreprise = await prisma.entreprise.findUnique({
    where: { email: normalizedOwnerEmail },
    include: { client: true },
  });

  let owner = ownerPerson?.client || ownerEntreprise?.client || null;

  // Si l'email correspond à un locataire, retourner une erreur
  if (owner && owner.profilType === ProfilType.LOCATAIRE) {
    return {
      success: false,
      alreadyExists: true,
      isTenant: true,
      message: "Cet email correspond à un compte existant. Veuillez nous contacter pour plus d'informations.",
      redirectTo: "/#contact",
      redirectLabel: "Contactez-nous",
    };
  }

  // Si le propriétaire existe, vérifier s'il a un IntakeLink soumis
  if (owner) {
    const existingOwnerIntakeLink = await prisma.intakeLink.findFirst({
      where: {
        clientId: owner.id,
        target: "OWNER",
        status: "SUBMITTED",
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    if (existingOwnerIntakeLink) {
      return {
        success: false,
        alreadyExists: true,
        alreadySubmitted: true,
        message: "Le propriétaire a déjà fait sa demande. Votre demande de bail notarié est en cours de traitement.",
        redirectTo: "/client/login",
      };
    }
    else{
      return {
        success: false,
        alreadyExists: true,
        alreadyPending: false,
        message: "Le propriétaire a déjà fait sa demande. Votre demande de bail notarié est en cours de traitement.",
        redirectTo: "/client/login",
      };
    }
  } else {
    // Créer un client locataire  // Créer un client temporaire avec profilType LOCATAIRE
  const tenant = await prisma.client.create({
    data: {
      type: ClientType.PERSONNE_PHYSIQUE,
      profilType: ProfilType.LOCATAIRE,
      // Pas d'email ni de téléphone pour l'instant, sera rempli dans le formulaire
    },
  });

  // Notification pour création de locataire
  await createNotificationForAllUsers(
    NotificationType.CLIENT_CREATED,
    "CLIENT",
    tenant.id,
    null, // Créé depuis la landing page, pas par un utilisateur
    { createdByForm: true ,profileType: ProfilType.LOCATAIRE }
  );

    // Créer un client propriétaire avec une Person
    owner = await prisma.client.create({
      data: {
        type: ClientType.PERSONNE_PHYSIQUE,
        profilType: ProfilType.PROPRIETAIRE,
        persons: {
          create: {
            email: normalizedOwnerEmail,
            isPrimary: true,
          },
        },
      },
    });

    // Créer automatiquement un User pour le propriétaire
    try {
      await createUserForClient(owner.id);
    } catch (error) {
      console.error("Erreur lors de la création du User pour le propriétaire:", error);
      // On continue même si la création du User échoue
    }

    // Notification pour création de propriétaire
    await createNotificationForAllUsers(
      NotificationType.CLIENT_CREATED,
      "CLIENT",
      owner.id,
      null, // Créé depuis la landing page, pas par un utilisateur
      { createdByForm: true ,profileType: ProfilType.PROPRIETAIRE }
    );


  // Créer un bien temporaire pour le propriétaire (sera complété lors du formulaire propriétaire)
  const property = await prisma.property.create({
    data: {
      fullAddress: "À compléter", // Adresse temporaire, sera mise à jour lors du formulaire propriétaire
      status: PropertyStatus.NON_LOUER,
      ownerId: owner.id,
    },
  });

  // Créer un bail temporaire qui relie propriétaire et locataire
  const bail = await prisma.bail.create({
    data: {
      bailType: BailType.BAIL_NU_3_ANS, // Valeur par défaut
      bailFamily: BailFamille.HABITATION, // Valeur par défaut
      status: BailStatus.DRAFT,
      rentAmount: 0, // Sera mis à jour lors du formulaire propriétaire
      monthlyCharges: 0,
      securityDeposit: 0,
      // Pas de date provisoire : la date d'effet et le jour de paiement restent vides jusqu'à leur saisie.
      effectiveDate: null,
      paymentDay: null,
      propertyId: property.id,
      parties: {
        connect: [
          { id: owner.id }, // Propriétaire
          { id: tenant.id }, // Locataire
        ],
      },
    },
  });

  // Créer un IntakeLink pour le formulaire locataire
  const tenantToken = randomBytes(32).toString("hex");
  const tenantIntakeLink = await prisma.intakeLink.create({
    data: {
      token: tenantToken,
      target: "TENANT",
      clientId: tenant.id,
      propertyId: property.id,
      bailId: bail.id,
      status: "PENDING",
    },
  });

  // Créer un IntakeLink pour le formulaire propriétaire
  const ownerToken = randomBytes(32).toString("hex");
  const ownerIntakeLink = await prisma.intakeLink.create({
    data: {
      token: ownerToken,
      target: "OWNER",
      clientId: owner.id,
      propertyId: property.id,
      bailId: bail.id,
      status: "PENDING",
    },
  });

  // Envoyer un email au propriétaire avec le formulaire
  const baseUrl = process.env.NEXT_PUBLIC_URL || "http://localhost:3000";
  const ownerFormUrl = `${baseUrl}/commencer/proprietaire/${ownerToken}`;
  
  // Récupérer les informations de Person ou Entreprise pour l'email
  const ownerPersonData = await prisma.person.findFirst({
    where: { clientId: owner.id, isPrimary: true },
  });

  const ownerEntrepriseData = await prisma.entreprise.findUnique({
    where: { clientId: owner.id },
  });

  const firstName = ownerPersonData?.firstName || "";
  const lastName = ownerPersonData?.lastName || "";
  
  try {
    await triggerOwnerFormEmail({
      to: ownerEmail,
      firstName: firstName,
      lastName: lastName,
      formUrl: ownerFormUrl,
      emailContext: "landing_tenant",
    });
  } catch (error) {
    console.error("Erreur lors du déclenchement de l'email au propriétaire:", error);
    // On continue même si l'email échoue
  }

  // Le lien du propriétaire part par e-mail au propriétaire : il n'est pas renvoyé au locataire.
  return {
    success: true,
    tenantToken: tenantIntakeLink.token,
  };
}
}
