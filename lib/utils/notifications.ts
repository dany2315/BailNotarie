// Module serveur interne (pas une action appelable depuis le navigateur).

import { prisma } from "@/lib/prisma";
import { NotificationType, ProfilType, Role } from "@prisma/client";
import { triggerNotificationEmail } from "@/lib/inngest/helpers";
import { notaireStepMessage } from "@/lib/utils/notaire-step-notification";
import type { NotificationEmailDetails } from "@/emails/mail-notification";

/**
 * Génère le message de notification à partir du type et des métadonnées
 */
function getNotificationMessageText(
  type: NotificationType,
  metadata?: Record<string, any> | null
): string {
  const meta = metadata || {};
  
  switch (type) {
    case "COMMENT_CREATED": {
      const entityType = meta.entityType || "élément";
      const entityName = meta.entityName || "cet élément";
      return `Nouveau commentaire sur le ${entityType}: ${entityName}`;
    }
    case "CLIENT_CREATED":
      return meta.createdByForm
        ? meta.profileType === ProfilType.LOCATAIRE
          ? "Nouveau locataire créé via formulaire"
          : "Nouveau propriétaire créé via formulaire"
        : meta.profileType === ProfilType.LOCATAIRE
          ? meta.bailPropertyLabel
            ? `Locataire ajouté au bail — ${meta.bailPropertyLabel}`
            : "Nouveau locataire ajouté à un bail"
          : "Nouveau propriétaire créé";
    case "CLIENT_CREATED_FROM_LANDING_PAGE":
      return meta.profileType === ProfilType.LOCATAIRE 
        ? "Nouveau locataire créé depuis la landing page"
        : "Nouveau propriétaire créé depuis la landing page";
    case "CLIENT_UPDATED":
      return meta.createdByForm 
        ? meta.profileType === ProfilType.LOCATAIRE 
          ? "Locataire modifié via formulaire"
          : "Propriétaire modifié via formulaire"
        : meta.profileType === ProfilType.LOCATAIRE 
          ? "Locataire modifié"
          : "Propriétaire modifié";
    case "CLIENT_DELETED":
      return "Client supprimé";
    case "PROPERTY_CREATED":
      return meta.createdByForm 
        ? "Nouveau bien créé par le propriétaire" 
        : "Nouveau bien créé ";
    case "PROPERTY_UPDATED":
      return meta.createdByForm 
        ? "Bien modifié par le propriétaire" 
        : "Bien modifié ";
    case "PROPERTY_DELETED":
      return "Bien supprimé";
    case "BAIL_CREATED":
      return meta.createdByForm 
        ? "Nouveau bail créé via formulaire" 
        : "Nouveau bail créé";
    case "BAIL_UPDATED":
      return meta.createdByForm 
        ? "Bail modifié par le propriétaire" 
        : "Bail modifié ";
    case "BAIL_DELETED":
      return "Bail supprimé";
    case "BAIL_STATUS_CHANGED":
      return notaireStepMessage(meta) ?? `Statut du bail changé: ${meta.oldStatus} → ${meta.newStatus}`;
    case "INTAKE_SUBMITTED":
      // Court : qui a envoyé son formulaire, sur quel dossier.
      return meta.clientName
        ? `Formulaire reçu — ${meta.clientName} (${meta.intakeTarget === "OWNER" ? "propriétaire" : "locataire"})${meta.propertyLabel ? ` · ${meta.propertyLabel}` : ""}`
        : `Formulaire ${meta.intakeTarget === "OWNER" ? "propriétaire" : "locataire"} soumis`;
    case "INTAKE_REVOKED":
      return "Lien d'intake révoqué";
    case "COMPLETION_STATUS_CHANGED": {
      const entityType = meta.entityType === "CLIENT" ? "client" : "bien";
      return `Statut de complétion du ${entityType} changé: ${meta.oldStatus} → ${meta.newStatus}`;
    }
    case "LEAD_CREATED":
      return "Nouveau lead créé";
    case "DIAGNOSTICS_TO_REVIEW": {
      const parts = [
        meta.toFix ? `${meta.toFix} à remplacer` : null,
        meta.toCheck ? `${meta.toCheck} à vérifier` : null,
      ].filter(Boolean);
      return `Diagnostics à régler — ${meta.propertyLabel || "un bien"}${parts.length ? ` : ${parts.join(", ")}` : ""}`;
    }
    case "COMPLEMENT_SUBMITTED":
      // Court : qui a répondu, sur quel dossier.
      return meta.role
        ? `Réponse reçue — ${meta.clientName || "le client"} (${meta.role})${meta.propertyLabel ? ` · ${meta.propertyLabel}` : ""}`
        : `Réponse reçue — ${meta.clientName || "le client"} a répondu à la demande${meta.propertyLabel ? ` (${meta.propertyLabel})` : ""}`;
    case "COMPLEMENT_REQUESTED_BY_NOTAIRE":
      return `Demande du notaire — ${meta.notaireName || "le notaire"} a demandé ${meta.count || ""} élément${(meta.count || 0) > 1 ? "s" : ""} à ${meta.clientName || "un client"}${meta.propertyLabel ? ` (${meta.propertyLabel})` : ""}`;
    case "LEAD_CONVERTED":
      return `Lead converti en ${meta.newProfilType === "PROPRIETAIRE" ? "propriétaire" : "locataire"}`;
    default:
      return "Nouvelle notification";
  }
}

/**
 * Génère le lien vers l'interface selon le type de notification
 */
function getNotificationInterfaceLink(
  targetType: string | null,
  targetId: string | null
): string {
  const baseUrl = process.env.NEXT_PUBLIC_URL || "http://localhost:3000";
  
  if (!targetType || !targetId) {
    return `${baseUrl}/interface/notifications`;
  }

  switch (targetType) {
    case "CLIENT":
      return `${baseUrl}/interface/clients/${targetId}`;
    case "PROPERTY":
      return `${baseUrl}/interface/properties/${targetId}`;
    case "BAIL":
      return `${baseUrl}/interface/baux/${targetId}`;
    case "NOTAIRE_DOSSIER":
      return `${baseUrl}/notaire/dossiers?dossierId=${targetId}`;
    case "INTAKE":
      return `${baseUrl}/interface/intakes`;
    case "COMMENT":
      // Les commentaires sont sur la page de l'entité concernée
      return `${baseUrl}/interface/notifications`;
    default:
      return `${baseUrl}/interface/notifications`;
  }
}

/**
 * Crée une notification pour tous les administrateurs (sauf celui qui a déclenché l'événement)
 */
export async function createNotificationForAllUsers(
  type: NotificationType,
  targetType: string | null,
  targetId: string | null,
  createdById: string | null,
  metadata?: Record<string, any>,
  /** Détail affiché dans l'e-mail (en plus du message de la notification). */
  emailDetails?: NotificationEmailDetails
) {
  // Récupérer tous les administrateurs sauf celui qui a créé l'événement
  const users = await prisma.user.findMany({
    where: {
      role: Role.ADMINISTRATEUR,
      ...(createdById ? { id: { not: createdById } } : {}),
    },
    select: { id: true, email: true, name: true },
  });

  if (users.length === 0) {
    return;
  }

  // Générer le message de notification
  const notificationMessage = getNotificationMessageText(type, metadata);
  const interfaceUrl = getNotificationInterfaceLink(targetType, targetId);

  // Créer une notification pour chaque utilisateur
  await prisma.notification.createMany({
    data: users.map((user) => ({
      type,
      targetType,
      targetId,
      createdById,
      recipientId: user.id,
      metadata: metadata || undefined,
    })),
  });

  // Envoyer un seul email à tous les admins (1 appel Resend au lieu de N)
  const adminEmails = users
    .filter((user) => user.email)
    .map((user) => user.email!);

  if (adminEmails.length > 0) {
    try {
      await triggerNotificationEmail({
        to: adminEmails,
        userName: null,
        notificationMessage,
        interfaceUrl,
        ...(emailDetails ? { details: emailDetails } : {}),
      });
    } catch (error) {
      console.error("Erreur lors du déclenchement de l'email admin:", error);
    }
  }
}

/**
 * Crée une notification pour un utilisateur spécifique
 */
export async function createNotificationForUser(
  type: NotificationType,
  recipientId: string,
  targetType: string | null,
  targetId: string | null,
  createdById: string | null,
  metadata?: Record<string, any>
) {
  // Récupérer l'utilisateur pour obtenir son email
  const user = await prisma.user.findUnique({
    where: { id: recipientId },
    select: { id: true, email: true, name: true },
  });

  if (!user) {
    return;
  }

  // Créer la notification
  await prisma.notification.create({
    data: {
      type,
      targetType,
      targetId,
      createdById,
      recipientId,
      metadata: metadata || undefined,
    },
  });

  // Déclencher l'envoi d'email si l'utilisateur a un email (asynchrone, ne bloque pas le rendu)
  if (user.email) {
    try {
      const notificationMessage = getNotificationMessageText(type, metadata);
      const interfaceUrl = getNotificationInterfaceLink(targetType, targetId);

      await triggerNotificationEmail({
        to: user.email,
        userName: user.name,
        notificationMessage,
        interfaceUrl,
      });
    } catch (error) {
      console.error(`Erreur lors du déclenchement de l'email à ${user.email}:`, error);
      // On continue même si l'email échoue
    }
  }
}

/**
 * Crée une notification pour plusieurs utilisateurs spécifiques
 */
export async function createNotificationForUsers(
  type: NotificationType,
  recipientIds: string[],
  targetType: string | null,
  targetId: string | null,
  createdById: string | null,
  metadata?: Record<string, any>
) {
  if (recipientIds.length === 0) {
    return;
  }

  // Filtrer les IDs pour exclure celui qui a créé l'événement
  const filteredIds = recipientIds.filter((id) => id !== createdById);
  
  if (filteredIds.length === 0) {
    return;
  }

  // Récupérer les utilisateurs pour obtenir leurs emails
  const users = await prisma.user.findMany({
    where: { id: { in: filteredIds } },
    select: { id: true, email: true, name: true },
  });

  // Créer les notifications
  await prisma.notification.createMany({
    data: users.map((user) => ({
      type,
      targetType,
      targetId,
      createdById,
      recipientId: user.id,
      metadata: metadata || undefined,
    })),
  });

  // Générer le message de notification
  const notificationMessage = getNotificationMessageText(type, metadata);
  const interfaceUrl = getNotificationInterfaceLink(targetType, targetId);

  // Envoyer un seul email à tous les destinataires (1 appel Resend au lieu de N)
  const recipientEmails = users
    .filter((user) => user.email)
    .map((user) => user.email!);

  if (recipientEmails.length > 0) {
    try {
      await triggerNotificationEmail({
        to: recipientEmails,
        userName: null,
        notificationMessage,
        interfaceUrl,
      });
    } catch (error) {
      console.error("Erreur lors du déclenchement de l'email:", error);
    }
  }
}

