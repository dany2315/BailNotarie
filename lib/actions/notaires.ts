"use server";

import { guardAction } from "@/lib/utils/action-error";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/auth-helpers";
import { revalidatePath } from "next/cache";
import { BailAuditEventType, BailStatus, NotificationType, Role } from "@prisma/client";
import { changeBailStatus, statusConflictMessage } from "@/lib/bail/change-status";
import { createNotificationForAllUsers } from "@/lib/utils/notifications";
import { z } from "zod";
import { resendSendEmail } from "@/lib/resend-rate-limited";
import MailNotaireAssignment from "@/emails/mail-notaire-assignment";
import { scheduleProvisionMessage, triggerNotaireWelcomeEmail, triggerDocumentRequestEmail } from "@/lib/inngest/helpers";
import { pusherServer } from "@/lib/pusher";
import { createBailAuditLog, getActorName, getClientGreetingName } from "@/lib/actions/bail-audit-log";
import { formatAgreementValue } from "@/lib/bail/agreement-terms";
import { formatEuros, formatFrenchDate } from "@/lib/utils/email-format";
import { birthCertificates } from "@/lib/comedec";
import { birthCertificateText } from "@/lib/utils/birth-commune";
import { notaireReviewForBail } from "@/lib/notaire/review";
import { SENT_DOCUMENTS } from "@/lib/complements/sent";

// Schémas de validation
const createNotaireSchema = z.object({
  email: z.string().email(),
  name: z.string().optional(),
});

const assignDossierSchema = z.object({
  bailId: z.string().min(1, "Le bail est requis"),
  notaireId: z.string().min(1, "Le notaire est requis"),
  notes: z.string().optional().nullable(),
});

const revokeAssignmentSchema = z.object({
  assignmentId: z.string(),
});

/**
 * Helper pour sérialiser les objets Decimal de Prisma en nombres
 * Cela évite l'erreur "Only plain objects can be passed to Client Components"
 */
function serializeDecimal(value: any): any {
  if (value && typeof value === 'object' && value.constructor?.name === 'Decimal') {
    return Number(value);
  }
  return value;
}

const createNotaireRequestSchema = z.object({
  dossierId: z.string().min(1, "Le dossier est requis"),
  title: z.string().min(1, "Le titre est requis"),
  content: z.string().min(1, "Le contenu est requis"),
  targetProprietaire: z.boolean().default(false),
  targetLocataire: z.boolean().default(false),
  targetPartyIds: z.array(z.string()).default([]), // IDs des parties spécifiques ciblées
});

/**
 * Créer un nouveau notaire
 */
export async function createNotaire(data: unknown) {
  return guardAction(() => createNotaireUnguarded(data));
}

async function createNotaireUnguarded(data: unknown) {
  const user = await requireRole([Role.ADMINISTRATEUR]);
  const validated = createNotaireSchema.parse(data);

  const email = validated.email.toLowerCase().trim();

  // Vérifier si l'utilisateur existe déjà
  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  // Une adresse déjà utilisée n'est jamais transformée en compte notaire : un client (ou un membre de l'équipe)
  // perdrait l'accès à son espace sans le savoir (recette du 17/11, M12).
  if (existingUser) {
    if (existingUser.role === Role.NOTAIRE) throw new Error("Ce notaire existe déjà.");
    throw new Error(
      existingUser.role === Role.UTILISATEUR
        ? "Cette adresse appartient déjà à un compte client. Utilisez une autre adresse pour le notaire."
        : "Cette adresse appartient déjà à un compte de l'équipe. Utilisez une autre adresse pour le notaire.",
    );
  }
  const [clientPerson, clientEntreprise] = await Promise.all([
    prisma.person.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } }),
    prisma.entreprise.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } }),
  ]);
  if (clientPerson || clientEntreprise) {
    throw new Error("Cette adresse appartient déjà à un client. Utilisez une autre adresse pour le notaire.");
  }

  // Créer un nouvel utilisateur avec le rôle NOTAIRE
  // Note: Better Auth créera automatiquement un compte, mais on peut aussi le créer manuellement
  // Pour l'instant, on crée juste l'utilisateur dans la base de données
  // Le notaire utilisera l'authentification OTP, donc pas besoin de mot de passe
  const newNotaire = await prisma.user.create({
    data: {
      email,
      name: validated.name,
      role: Role.NOTAIRE,
      emailVerified: false, // Sera vérifié lors de la première connexion OTP
    },
  });

  // Envoyer un email de bienvenue via Inngest
  try {
    const baseUrl = process.env.NEXT_PUBLIC_URL || "https://www.bailnotarie.fr";
    const loginUrl = `${baseUrl}/notaire/login`;

    await triggerNotaireWelcomeEmail({
      email: newNotaire.email,
      userName: newNotaire.name,
      loginUrl,
    });
  } catch (emailError) {
    console.error("Erreur lors de l'envoi de l'email de bienvenue:", emailError);
    // Ne pas faire échouer la création si l'email échoue
  }

  revalidatePath("/interface/notaires");
  return newNotaire;
}

/**
 * Assigner un dossier à un notaire
 * Un dossier = un bail avec toutes ses données (parties et bien)
 */
export async function assignDossierToNotaire(data: unknown) {
  // Les refus (« déjà assigné à ce notaire »…) doivent arriver lisibles à l'écran : en production, Next.js masque
  // le message d'une erreur levée.
  return guardAction(() => assignDossierToNotaireUnguarded(data));
}

async function assignDossierToNotaireUnguarded(data: unknown) {
  const user = await requireRole([Role.ADMINISTRATEUR]);
  const validated = assignDossierSchema.parse(data);

  // Vérifier que le notaire existe et est bien un notaire
  const notaire = await prisma.user.findUnique({
    where: { id: validated.notaireId },
    select: { id: true, email: true, name: true, role: true },
  });

  if (!notaire || notaire.role !== Role.NOTAIRE) {
    throw new Error("Notaire introuvable ou invalide");
  }

  // Récupérer le bail avec sa propriété et ses parties
  const bail = await prisma.bail.findUnique({
    where: { id: validated.bailId },
    include: {
      property: {
        include: {
          owner: {
            include: {
              persons: { where: { isPrimary: true }, take: 1 },
              entreprise: true,
            },
          },
        },
      },
      parties: {
        include: {
          persons: { orderBy: { isPrimary: "desc" }, include: { documents: { where: SENT_DOCUMENTS, select: { kind: true } } } },
          entreprise: true,
        },
      },
    },
  });

  if (!bail) {
    throw new Error("Bail introuvable");
  }

  if (!bail.property) {
    throw new Error("Le bail doit être associé à une propriété");
  }

  // Utiliser le propriétaire de la propriété comme client principal
  // Si le propriétaire n'est pas dans les parties, on l'ajoute logiquement
  const clientId = bail.property.ownerId;

  // Un dossier n'a qu'un notaire. Réassigner remplace l'assignation existante (même ligne, donc les demandes
  // déjà faites restent attachées au dossier) : l'ancien notaire perd l'accès. Rien n'est supprimé.
  const existingAssignments = await prisma.dossierNotaireAssignment.findMany({
    where: { bailId: validated.bailId },
    select: { id: true, notaireId: true },
    orderBy: { assignedAt: "desc" },
  });
  if (existingAssignments.length > 0 && existingAssignments.every((a) => a.notaireId === validated.notaireId)) {
    throw new Error(
      `Ce dossier est déjà assigné à ${notaire.name || notaire.email}. Pour le réassigner, choisissez un autre notaire.`,
    );
  }

  const assignmentData = {
    clientId: clientId,
    propertyId: bail.propertyId,
    bailId: validated.bailId,
    notaireId: validated.notaireId,
    assignedById: user.id,
    notes: validated.notes || null,
  };
  const assignment = await prisma.$transaction(async (tx) => {
    if (existingAssignments.length > 0) {
      await tx.dossierNotaireAssignment.updateMany({
        where: { bailId: validated.bailId },
        // Nouveau notaire : son propre message sur la provision partira.
        data: { ...assignmentData, assignedAt: new Date(), provisionMessageSentAt: null },
      });
    }
    const include = {
      client: {
        include: {
          persons: { where: { isPrimary: true }, take: 1 },
          entreprise: true,
        },
      },
      property: true,
      bail: {
        include: {
          property: true,
          parties: {
            include: {
              persons: { where: { isPrimary: true }, take: 1 },
              entreprise: true,
            },
          },
        },
      },
      notaire: {
        select: { id: true, email: true, name: true },
      },
    } as const;
    return existingAssignments.length > 0
      ? tx.dossierNotaireAssignment.findFirstOrThrow({ where: { id: existingAssignments[0].id }, include })
      : tx.dossierNotaireAssignment.create({ data: assignmentData, include });
  });

  await createBailAuditLog({
    bailId: validated.bailId,
    eventType: BailAuditEventType.NOTAIRE_ASSIGNED,
    actorId: user.id,
    actorName: getActorName(user),
    notaireId: notaire.id,
    notaireName: notaire.name || notaire.email,
  });

  // Dans quelques minutes : message du notaire aux clients (prix du bail et provision).
  await scheduleProvisionMessage({ bailId: validated.bailId, notaireId: notaire.id });

  // Envoyer un email de notification au notaire (optionnel)
  try {
    const client = bail.property.owner;
    const clientName = client?.entreprise?.legalName || 
                      (client?.persons?.[0] ? `${client.persons[0].firstName || ""} ${client.persons[0].lastName || ""}`.trim() : "Client") ||
                      "Client";
    const propertyAddress = bail.property.fullAddress || undefined;
    // Résumé du dossier tel qu'il est au moment de l'assignation. « Pièces vérifiées » seulement si l'équipe a
    // réellement validé le bien et chaque partie.
    const ownerParty = bail.parties.find((party) => party.profilType === "PROPRIETAIRE") ?? client;
    const tenantParty = bail.parties.find((party) => party.profilType === "LOCATAIRE") ?? null;
    const documentsVerified =
      !!tenantParty &&
      bail.property.completionStatus === "COMPLETED" &&
      [ownerParty, tenantParty].every((party) => party?.completionStatus === "COMPLETED");
    const surface = bail.property.surfaceM2 ? `${Number(bail.property.surfaceM2).toLocaleString("fr-FR")} m²` : null;
    const rent = formatEuros(bail.rentAmount);
    const charges = bail.monthlyCharges ? formatEuros(bail.monthlyCharges) : null;
    const bailTypeLabel = formatAgreementValue("bailType", bail.bailType);
    const ownerName = getClientGreetingName(ownerParty) || clientName;
    const tenantName = getClientGreetingName(tenantParty);
    const effectiveDate = formatFrenchDate(bail.effectiveDate);
    // Communes de naissance raccordées ou non à COMEDEC, et actes déjà fournis.
    const certificates = (
      await birthCertificates(bail.parties.filter((party) => party.type === "PERSONNE_PHYSIQUE").flatMap((party) => party.persons))
    ).map((item) => ({ name: item.personName, text: birthCertificateText(item) }));

    await resendSendEmail({
      from: "BailNotarie – Équipe <contact@bailnotarie.fr>",
      to: notaire.email,
      subject: `${documentsVerified ? "Nouveau dossier complet" : "Nouveau dossier"} : ${[bailTypeLabel, propertyAddress || clientName].filter(Boolean).join(", ")}`,
      react: MailNotaireAssignment({
        userName: notaire.name,
        clientName,
        propertyAddress: [propertyAddress, surface].filter(Boolean).join(" · ") || undefined,
        bailTypeLabel,
        ownerName,
        tenantName,
        rentText: rent ? `${rent}${charges ? ` + ${charges} de charges` : ""}` : null,
        documentsVerified,
        effectiveDate,
        birthCertificates: certificates,
        notes: validated.notes || undefined,
        interfaceUrl: `${process.env.NEXT_PUBLIC_URL || "https://www.bailnotarie.fr"}/notaire/dossiers/${assignment.id}`,
      }),
    });
  } catch (emailError) {
    console.error("Erreur lors de l'envoi de l'email d'assignation:", emailError);
    // Ne pas faire échouer l'assignation si l'email échoue
  }

  // Sérialiser les données pour convertir les Decimal en nombres
  const serializedAssignment = JSON.parse(JSON.stringify(assignment, (key, value) => serializeDecimal(value)));

  revalidatePath("/interface/notaires");
  revalidatePath("/interface/baux");
  revalidatePath(`/interface/baux/${validated.bailId}`);
  return serializedAssignment;
}

/**
 * Récupérer tous les dossiers assignés à un notaire
 */
export async function getDossiersByNotaire(notaireId?: string) {
  const user = await requireAuth();
  
  // Si notaireId n'est pas fourni, utiliser l'utilisateur connecté
  const targetNotaireId = notaireId || user.id;

  // Vérifier que l'utilisateur est un notaire ou un admin
  if (user.role !== Role.NOTAIRE && user.role !== Role.ADMINISTRATEUR) {
    throw new Error("Non autorisé");
  }

  // Si l'utilisateur est un notaire, il ne peut voir que ses propres dossiers
  if (user.role === Role.NOTAIRE && user.id !== targetNotaireId) {
    throw new Error("Non autorisé");
  }

  const assignments = await prisma.dossierNotaireAssignment.findMany({
    where: {
      notaireId: targetNotaireId,
    },
    include: {
      client: {
        include: {
          persons: { where: { isPrimary: true }, take: 1 },
          entreprise: true,
        },
      },
      property: true,
      bail: {
        include: {
          property: true,
          parties: {
            include: {
              persons: {
                orderBy: { isPrimary: 'desc' },
              },
              entreprise: true,
              documents: { where: SENT_DOCUMENTS },
            },
          },
        },
      },
      notaire: {
        select: { id: true, email: true, name: true },
      },
      assignedBy: {
        select: { id: true, email: true, name: true },
      },
    },
    orderBy: {
      assignedAt: "desc",
    },
  });

  // Sérialiser les données pour convertir les Decimal en nombres
  // Cela évite l'erreur "Only plain objects can be passed to Client Components"
  const serializedAssignments = JSON.parse(JSON.stringify(assignments, (key, value) => serializeDecimal(value)));

  return serializedAssignments;
}

/**
 * Récupérer un dossier spécifique (vérifie que le notaire y a accès)
 */
export async function getDossierById(assignmentId: string) {
  const user = await requireAuth();

  const assignment = await prisma.dossierNotaireAssignment.findUnique({
    where: { id: assignmentId },
    include: {
      client: {
        include: {
          persons: true,
          entreprise: true,
          documents: true,
        },
      },
      property: {
        include: {
          documents: true,
        },
      },
      bail: {
        include: {
          property: true,
          documents: true,
          parties: {
            include: {
              persons: true,
              entreprise: true,
            },
          },
        },
      },
      notaire: {
        select: { id: true, email: true, name: true },
      },
      assignedBy: {
        select: { id: true, email: true, name: true },
      },
      requests: {
        include: {
          createdBy: {
            select: { id: true, email: true, name: true },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      },
    },
  });

  if (!assignment) {
    throw new Error("Dossier introuvable");
  }

  // Vérifier que l'utilisateur a accès à ce dossier
  if (user.role === Role.NOTAIRE && assignment.notaireId !== user.id) {
    throw new Error("Non autorisé");
  }

  if (user.role !== Role.NOTAIRE && user.role !== Role.ADMINISTRATEUR) {
    throw new Error("Non autorisé");
  }

  // Sérialiser les données pour convertir les Decimal en nombres
  const serializedAssignment = JSON.parse(JSON.stringify(assignment, (key, value) => serializeDecimal(value)));

  return serializedAssignment;
}

/**
 * Révoquer une assignation
 */
export async function revokeAssignment(data: unknown) {
  const user = await requireRole([Role.ADMINISTRATEUR]);
  const validated = revokeAssignmentSchema.parse(data);

  const assignment = await prisma.dossierNotaireAssignment.findUnique({
    where: { id: validated.assignmentId },
    include: {
      requests: {
        include: {
          documents: {
            select: {
              id: true,
              fileKey: true,
            },
          },
          bailMessages: {
            include: {
              document: {
                select: {
                  id: true,
                  fileKey: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!assignment) {
    throw new Error("Assignation introuvable");
  }

  // Collecter tous les documents à supprimer (documents directs + documents des messages)
  const allDocumentFileKeys: string[] = [];
  
  for (const request of assignment.requests) {
    // Documents directs de la demande
    for (const doc of request.documents || []) {
      allDocumentFileKeys.push(doc.fileKey);
    }
    
    // Documents des messages
    for (const message of request.bailMessages || []) {
      if (message.document) {
        allDocumentFileKeys.push(message.document.fileKey);
      }
    }
  }

  // Supprimer tous les fichiers AWS S3
  if (allDocumentFileKeys.length > 0) {
    const { deleteBlobFiles } = await import("@/lib/document-storage");
    await deleteBlobFiles(allDocumentFileKeys);
  }

  // Supprimer les documents directs des demandes (les documents des messages seront supprimés en cascade)
  const requestIds = assignment.requests.map(r => r.id);
  if (requestIds.length > 0) {
    const { deleteDocumentsFromDB } = await import("@/lib/document-storage");
    await deleteDocumentsFromDB({ notaireRequestId: { in: requestIds } });
  }

  // Supprimer le dossier (les NotaireRequest seront supprimés en cascade)
  await prisma.dossierNotaireAssignment.delete({
    where: { id: validated.assignmentId },
  });

  revalidatePath("/interface/notaires");
  revalidatePath("/interface/baux");
  return { success: true };
}

/**
 * Récupérer tous les notaires
 */
export async function getAllNotaires() {
  await requireRole([Role.ADMINISTRATEUR]);

  const notaires = await prisma.user.findMany({
    where: {
      role: Role.NOTAIRE,
    },
    include: {
      _count: {
        select: {
          notaireAssignments: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  return notaires;
}

/**
 * Récupérer toutes les assignations (pour l'admin)
 */
export async function getAllAssignations() {
  await requireRole([Role.ADMINISTRATEUR]);

  const assignments = await prisma.dossierNotaireAssignment.findMany({
    include: {
      client: {
        include: {
          persons: { where: { isPrimary: true }, take: 1 },
          entreprise: true,
        },
      },
      property: true,
      bail: true,
      notaire: {
        select: { id: true, email: true, name: true },
      },
      assignedBy: {
        select: { id: true, email: true, name: true },
      },
    },
    orderBy: {
      assignedAt: "desc",
    },
  });

  // Sérialiser les données pour convertir les Decimal en nombres
  const serializedAssignments = JSON.parse(JSON.stringify(assignments, (key, value) => serializeDecimal(value)));

  return serializedAssignments;
}

/**
 * Créer une demande du notaire
 */
export async function createNotaireRequest(data: unknown) {
  const user = await requireAuth();
  
  // Vérifier que l'utilisateur est un notaire
  if (user.role !== Role.NOTAIRE && user.role !== Role.ADMINISTRATEUR) {
    throw new Error("Non autorisé");
  }

  const validated = createNotaireRequestSchema.parse(data);

  // Vérifier que le dossier existe et que le notaire y a accès
  const dossier = await prisma.dossierNotaireAssignment.findUnique({
    where: { id: validated.dossierId },
  });

  if (!dossier) {
    throw new Error("Dossier introuvable");
  }

  // Si l'utilisateur est un notaire, vérifier qu'il a accès à ce dossier
  if (user.role === Role.NOTAIRE && dossier.notaireId !== user.id) {
    throw new Error("Non autorisé");
  }

  // Vérifier qu'au moins un destinataire est sélectionné
  const hasTargetPartyIds = validated.targetPartyIds && validated.targetPartyIds.length > 0;
  if (!validated.targetProprietaire && !validated.targetLocataire && !hasTargetPartyIds) {
    throw new Error("Au moins un destinataire doit être sélectionné");
  }

  // Si des parties spécifiques sont ciblées, vérifier qu'elles appartiennent au bail du dossier
  if (hasTargetPartyIds && dossier.bailId) {
    const bail = await prisma.bail.findUnique({
      where: { id: dossier.bailId },
      include: { parties: true },
    });
    if (bail) {
      const validPartyIds = bail.parties.map(p => p.id);
      const invalidPartyIds = validated.targetPartyIds.filter(id => !validPartyIds.includes(id));
      if (invalidPartyIds.length > 0) {
        throw new Error(`Les parties suivantes n'appartiennent pas à ce bail: ${invalidPartyIds.join(", ")}`);
      }
    }
  }

  // Créer la demande
  const request = await prisma.notaireRequest.create({
    data: {
      dossierId: validated.dossierId,
      title: validated.title,
      content: validated.content,
      targetProprietaire: validated.targetProprietaire,
      targetLocataire: validated.targetLocataire,
      targetPartyIds: validated.targetPartyIds || [],
      createdById: user.id,
    },
    include: {
      createdBy: {
        select: { id: true, email: true, name: true },
      },
    },
  });

  // Émettre l'événement Pusher pour notifier les clients
  if (dossier.bailId) {
    try {
      await pusherServer.trigger(`presence-bail-${dossier.bailId}`, "new-request", {
        request: {
          ...request,
          createdAt: request.createdAt.toISOString(),
        },
      });
    } catch (error) {
      console.error("Erreur lors de l'émission Pusher:", error);
      // Ne pas faire échouer la fonction si Pusher échoue
    }

    // Envoyer un email aux destinataires via Inngest
    try {
      // Récupérer le bail avec ses parties, utilisateurs et adresse
      const bail = await prisma.bail.findUnique({
        where: { id: dossier.bailId },
        include: {
          property: {
            select: { fullAddress: true },
          },
          parties: {
            include: {
              users: {
                select: {
                  email: true,
                  name: true,
                },
              },
              persons: {
                where: { isPrimary: true },
                take: 1,
                select: {
                  firstName: true,
                  lastName: true,
                },
              },
              entreprise: {
                select: {
                  legalName: true,
                  name: true,
                },
              },
            },
          },
        },
      });

      if (bail) {
        const rawBase = process.env.NEXT_PUBLIC_URL || "https://www.bailnotarie.fr";
        const baseUrl = rawBase.trim().endsWith("/") ? rawBase.trim().slice(0, -1) : rawBase.trim();
        const bailAddress = bail.property?.fullAddress || null;
        const notaireName = user.name || user.email;

        // Déterminer les parties destinataires
        const targetParties = bail.parties.filter(party => {
          if (hasTargetPartyIds && validated.targetPartyIds.includes(party.id)) {
            return true;
          }
          if (validated.targetProprietaire && party.profilType === "PROPRIETAIRE") {
            return true;
          }
          if (validated.targetLocataire && party.profilType === "LOCATAIRE") {
            return true;
          }
          return false;
        });

        // Envoyer un email à chaque utilisateur des parties destinataires
        for (const party of targetParties) {
          for (const partyUser of party.users) {
            // Construire le nom du destinataire
            const primaryPerson = party.persons[0];
            const recipientName = partyUser.name || 
              (primaryPerson ? `${primaryPerson.firstName || ""} ${primaryPerson.lastName || ""}`.trim() : null) ||
              (party.entreprise?.legalName || party.entreprise?.name) ||
              null;

            // Lien complet vers le chat (même cible que "Répondre" sur le dashboard), avec ?chat=1 pour ouvrir le chat directement
            const chatUrl = party.profilType === "PROPRIETAIRE"
              ? `${baseUrl}/client/proprietaire/demandes?open=bail-${dossier.bailId}&chat=1`
              : `${baseUrl}/client/locataire/baux/${dossier.bailId}?chat=1`;

            await triggerDocumentRequestEmail({
              recipientEmail: partyUser.email,
              recipientName,
              notaireName,
              requestTitle: validated.title,
              requestContent: validated.content,
              bailAddress,
              chatUrl,
            });
          }
        }
      }
    } catch (emailError) {
      console.error("Erreur lors de l'envoi des emails de demande de document:", emailError);
      // Ne pas faire échouer la fonction si les emails échouent
    }
  }

  revalidatePath(`/notaire/dossiers/${validated.dossierId}`);
  return request;
}

/**
 * Récupère les documents annexes d'un dossier
 * - Documents liés aux demandes du notaire (via notaireRequestId)
 * - Documents envoyés via le chat sans demande (via BailMessage sans notaireRequestId)
 * Filtrés par partie
 */
export async function getDossierAnnexDocuments(dossierId: string) {
  const user = await requireAuth();

  // Vérifier que l'utilisateur est un notaire
  if (user.role !== Role.NOTAIRE && user.role !== Role.ADMINISTRATEUR) {
    throw new Error("Non autorisé");
  }

  // Récupérer le dossier
  const dossier = await prisma.dossierNotaireAssignment.findUnique({
    where: { id: dossierId },
    include: {
      requests: {
        select: {
          id: true,
          title: true,
        },
      },
    },
  });

  if (!dossier) {
    throw new Error("Dossier introuvable");
  }

  // Vérifier que le notaire a accès à ce dossier
  if (user.role === Role.NOTAIRE && dossier.notaireId !== user.id) {
    throw new Error("Non autorisé");
  }

  if (!dossier.bailId) {
    return [];
  }

  // Récupérer le bail pour connaître les parties avec leurs informations complètes
  const bail = await prisma.bail.findUnique({
    where: { id: dossier.bailId },
    include: {
      parties: {
        select: {
          id: true,
          profilType: true,
          entreprise: {
            select: {
              legalName: true,
              name: true,
            },
          },
          persons: {
            select: {
              firstName: true,
              lastName: true,
              isPrimary: true,
            },
            orderBy: { isPrimary: "desc" },
          },
        },
      },
    },
  });

  if (!bail) {
    return [];
  }

  const bailParties = bail.parties;
  const requestIds = dossier.requests.map(r => r.id);

  // Récupérer les documents directement liés aux demandes (via notaireRequestId)
  const documentsFromRequests = await prisma.document.findMany({
    where: {
      notaireRequestId: { in: requestIds },
      bailId: dossier.bailId,
    },
    include: {
      client: {
        select: {
          id: true,
          profilType: true,
          entreprise: {
            select: {
              legalName: true,
              name: true,
            },
          },
          persons: {
            where: { isPrimary: true },
            take: 1,
            select: {
              firstName: true,
              lastName: true,
            },
          },
        },
      },
      uploadedBy: {
        select: {
          id: true,
          email: true,
          name: true,
        },
      },
      notaireRequest: {
        select: {
          id: true,
          title: true,
        },
      },
    },
  });

  // Récupérer les documents envoyés via le chat sans demande (via BailMessage sans notaireRequestId)
  const messagesWithoutRequest = await prisma.bailMessage.findMany({
    where: {
      bailId: dossier.bailId,
      documentId: { not: null },
      notaireRequestId: null, // Documents du chat sans demande
    },
    include: {
      document: {
        include: {
          client: {
            select: {
              id: true,
              profilType: true,
              entreprise: {
                select: {
                  legalName: true,
                  name: true,
                },
              },
              persons: {
                where: { isPrimary: true },
                take: 1,
                select: {
                  firstName: true,
                  lastName: true,
                },
              },
            },
          },
          uploadedBy: {
            select: {
              id: true,
              email: true,
              name: true,
            },
          },
        },
      },
      sender: {
        select: {
          id: true,
          email: true,
          name: true,
          clientId: true,
        },
      },
    },
  });

  // Collecter tous les documents avec leurs informations
  const documentsByParty: Record<string, Array<{
    id: string;
    label: string | null;
    fileKey: string;
    mimeType: string | null;
    size: number | null;
    createdAt: Date;
    uploadedBy: {
      id: string;
      email: string;
      name: string | null;
    };
    requestTitle: string | null;
    requestId: string | null;
  }>> = {};

  // Traiter les documents liés aux demandes
  for (const doc of documentsFromRequests) {
    const partyId = doc.clientId || "unknown";
    
    if (!documentsByParty[partyId]) {
      documentsByParty[partyId] = [];
    }

    documentsByParty[partyId].push({
      id: doc.id,
      label: doc.label,
      fileKey: doc.fileKey,
      mimeType: doc.mimeType,
      size: doc.size,
      createdAt: doc.createdAt,
      uploadedBy: {
        id: doc.uploadedBy?.id || "",
        email: doc.uploadedBy?.email || "",
        name: doc.uploadedBy?.name || null,
      },
      requestTitle: doc.notaireRequest?.title || null,
      requestId: doc.notaireRequest?.id || null,
    });
  }

  // Traiter les documents du chat sans demande
  for (const message of messagesWithoutRequest) {
    if (!message.document) continue;

    // Déterminer à quelle partie appartient le document
    let partyId: string | null = null;
    
    // D'abord essayer via le clientId du document
    if (message.document.clientId) {
      partyId = message.document.clientId;
    } 
    // Sinon essayer via le sender du message
    else if (message.sender.clientId) {
      partyId = message.sender.clientId;
    }

    const key = partyId || "unknown";

    if (!documentsByParty[key]) {
      documentsByParty[key] = [];
    }

    documentsByParty[key].push({
      id: message.document.id,
      label: message.document.label,
      fileKey: message.document.fileKey,
      mimeType: message.document.mimeType,
      size: message.document.size,
      createdAt: message.document.createdAt,
      uploadedBy: {
        id: message.document.uploadedBy?.id || message.sender.id,
        email: message.document.uploadedBy?.email || message.sender.email,
        name: message.document.uploadedBy?.name || message.sender.name,
      },
      requestTitle: null, // Pas de demande pour les documents du chat
      requestId: null,
    });
  }

  // Fonction helper pour obtenir le nom d'une partie
  const getPartyName = (party: typeof bailParties[0] | undefined): string => {
    if (!party) return "Non identifié";
    if (party.entreprise) {
      return party.entreprise.legalName || party.entreprise.name;
    }
    const primaryPerson = party.persons?.find(p => p.isPrimary) || party.persons?.[0];
    if (primaryPerson) {
      return `${primaryPerson.firstName || ""} ${primaryPerson.lastName || ""}`.trim() || "Client";
    }
    return "Client";
  };

  // Organiser les documents par partie avec les informations de la partie
  const result = Object.entries(documentsByParty).map(([partyId, documents]) => {
    const party = bailParties.find(p => p.id === partyId);
    return {
      partyId: partyId === "unknown" ? null : partyId,
      partyName: getPartyName(party),
      profilType: party?.profilType || null,
      documents: documents.sort((a, b) => 
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    };
  });

  return result;
}

/**
 * Supprimer une demande de document et ses documents associés
 */
export async function deleteNotaireRequest(requestId: string) {
  const user = await requireAuth();

  // Vérifier que l'utilisateur est un notaire
  if (user.role !== Role.NOTAIRE && user.role !== Role.ADMINISTRATEUR) {
    throw new Error("Seuls les notaires peuvent supprimer des demandes");
  }

  // Récupérer la demande avec ses relations
  const request = await prisma.notaireRequest.findUnique({
    where: { id: requestId },
    include: {
      dossier: true,
      bailMessages: {
        include: {
          document: true,
        },
      },
      documents: {
        select: {
          id: true,
          fileKey: true,
        },
      },
    },
  });

  if (!request) {
    throw new Error("Demande introuvable");
  }

  // Vérifier que le notaire a accès à ce dossier
  if (user.role === Role.NOTAIRE && request.dossier.notaireId !== user.id) {
    throw new Error("Non autorisé");
  }

  // Collecter tous les documents à supprimer (messages + documents directs de la demande)
  const allDocumentFileKeys: string[] = [];
  
  // Documents des messages
  for (const message of request.bailMessages) {
    if (message.document) {
      allDocumentFileKeys.push(message.document.fileKey);
    }
  }
  
  // Documents directs de la demande
  for (const doc of request.documents || []) {
    allDocumentFileKeys.push(doc.fileKey);
  }

  // Supprimer tous les fichiers AWS S3
  if (allDocumentFileKeys.length > 0) {
    const { deleteBlobFiles } = await import("@/lib/document-storage");
    await deleteBlobFiles(allDocumentFileKeys);
  }

  // Supprimer les documents des messages
  const { deleteFileFromS3, extractS3KeyFromUrl } = await import("@/lib/utils/s3-client");
  for (const message of request.bailMessages) {
    if (message.document) {
      try {
        // Supprimer le document de la base de données
        const { deleteDocumentFromDB } = await import("@/lib/document-storage");
        await deleteDocumentFromDB(message.document.id);
      } catch (error) {
        // Ne pas faire échouer la suppression si un document ne peut pas être supprimé
        console.error(`Erreur lors de la suppression du document ${message.document.id}:`, error);
      }
    }
  }

  // Supprimer les documents directs de la demande
  if (request.documents && request.documents.length > 0) {
    const { deleteDocumentsFromDB } = await import("@/lib/document-storage");
    await deleteDocumentsFromDB({ notaireRequestId: requestId });
  }

  // Supprimer les messages associés à la demande
  await prisma.bailMessage.deleteMany({
    where: { notaireRequestId: requestId },
  });

  // Supprimer la demande
  await prisma.notaireRequest.delete({
    where: { id: requestId },
  });

  // Émettre l'événement Pusher pour notifier les clients
  if (request.dossier.bailId) {
    try {
      await pusherServer.trigger(`presence-bail-${request.dossier.bailId}`, "request-deleted", {
        requestId,
      });
    } catch (error) {
      console.error("Erreur lors de l'émission Pusher:", error);
      // Ne pas faire échouer la fonction si Pusher échoue
    }
  }

  revalidatePath(`/notaire/dossiers/${request.dossierId}`);
  if (request.dossier.bailId) {
    revalidatePath(`/client/proprietaire/baux/${request.dossier.bailId}`);
    revalidatePath(`/client/locataire/baux/${request.dossier.bailId}`);
  }

  return { success: true };
}

/**
 * Récupérer les demandes d'un dossier
 */
export async function getNotaireRequestsByDossier(dossierId: string) {
  const user = await requireAuth();

  // Vérifier que le dossier existe et que le notaire y a accès
  const dossier = await prisma.dossierNotaireAssignment.findUnique({
    where: { id: dossierId },
  });

  if (!dossier) {
    throw new Error("Dossier introuvable");
  }

  // Vérifier que l'utilisateur a accès à ce dossier
  if (user.role === Role.NOTAIRE && dossier.notaireId !== user.id) {
    throw new Error("Non autorisé");
  }

  if (user.role !== Role.NOTAIRE && user.role !== Role.ADMINISTRATEUR) {
    throw new Error("Non autorisé");
  }

  const requests = await prisma.notaireRequest.findMany({
    where: { dossierId },
    include: {
      createdBy: {
        select: { id: true, email: true, name: true },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  return requests;
}

/**
 * Mettre à jour le statut d'un bail depuis le notaire
 */
const updateBailStatusSchema = z.object({
  bailId: z.string().min(1, "Le bail est requis"),
  status: z.enum(["READY_FOR_NOTARY", "CLIENT_CONTACTED", "PROVISION_RECEIVED", "SIGNED", "DESISTE", "CLASSE_SANS_SUITE"]),
  /** Statut affiché sur l'écran du notaire : un dossier changé entre-temps n'est pas écrasé. */
  from: z.nativeEnum(BailStatus).optional(),
});

export async function updateBailStatusByNotaire(data: unknown) {
  const user = await requireAuth();

  if (user.role !== Role.NOTAIRE && user.role !== Role.ADMINISTRATEUR) {
    throw new Error("Non autorisé");
  }

  const validated = updateBailStatusSchema.parse(data);

  // Vérifier que le notaire a accès à un dossier lié à ce bail
  const assignment = await prisma.dossierNotaireAssignment.findFirst({
    where: {
      bailId: validated.bailId,
      ...(user.role === Role.NOTAIRE ? { notaireId: user.id } : {}),
    },
  });

  if (!assignment) {
    throw new Error("Dossier introuvable ou non autorisé");
  }

  // « Signé » : seulement quand le notaire a vérifié toutes les pièces et qu'il n'en manque aucune.
  if (validated.status === "SIGNED" && user.role === Role.NOTAIRE) {
    const review = await notaireReviewForBail(validated.bailId);
    if (!review || !review.done) return { success: false as const, error: review?.reason ?? "Vérification du dossier à terminer" };
  }

  // Historique du dossier : qui a fait avancer le dossier, et de quel statut à quel statut ; une seule ligne,
  // même si le bouton est pressé deux fois.
  const change = await changeBailStatus({ bailId: validated.bailId, from: validated.from, to: validated.status, actor: user });
  if (change.outcome === "missing") return { success: false as const, error: "Dossier introuvable" };
  if (change.outcome === "conflict") return { success: false as const, error: statusConflictMessage(change.current) };
  if (change.outcome === "changed") {
    const bail = await prisma.bail.findUniqueOrThrow({ where: { id: validated.bailId }, select: { id: true, propertyId: true } });
    const before = { status: change.from };
    // L'équipe suit le dossier chez le notaire : chaque étape qu'il fait (clients contactés, provision reçue,
    // signé, arrêt ou retour en arrière) arrive dans ses notifications, avec l'e-mail habituel.
    if (user.role === Role.NOTAIRE) {
      const property = await prisma.property.findUnique({ where: { id: bail.propertyId }, select: { label: true, fullAddress: true } });
      await createNotificationForAllUsers(NotificationType.BAIL_STATUS_CHANGED, "BAIL", bail.id, user.id, {
        byNotaire: true,
        notaireName: getActorName(user),
        propertyLabel: property?.label || property?.fullAddress || null,
        oldStatus: before.status,
        newStatus: change.to,
      }).catch((error) => console.error("[notaires] notification étape notaire", error));
    }
  }

  revalidatePath("/notaire");
  revalidatePath("/notaire/dossiers");

  return { success: true, status: validated.status };
}
