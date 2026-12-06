// Module serveur interne (pas une action appelable depuis le navigateur).

import { prisma } from "@/lib/prisma";
import { NotificationType } from "@prisma/client";
import { triggerNotificationEmail } from "@/lib/inngest/helpers";
import { describeNotification } from "@/lib/notifications/catalog";
import { notifyTeam } from "@/lib/notifications/notify";
import type { NotificationEmailDetails } from "@/emails/mail-notification";

/** Texte d'une notification en une ligne (e-mails du notaire). Le texte vient du catalogue, comme dans la cloche. */
function getNotificationMessageText(type: NotificationType, targetType: string | null, targetId: string | null, metadata?: Record<string, any> | null): string {
  const view = describeNotification({ type, targetType, targetId, metadata });
  return view.body ? `${view.title} — ${view.body}` : view.title;
}

/** Lien absolu de la page concernée (e-mails du notaire). */
function getNotificationInterfaceLink(type: NotificationType, targetType: string | null, targetId: string | null, metadata?: Record<string, any> | null): string {
  const baseUrl = (process.env.NEXT_PUBLIC_URL || "http://localhost:3000").replace(/\/$/, "");
  const href = describeNotification({ type, targetType, targetId, metadata }).href;
  return href && href.startsWith("/") ? `${baseUrl}${href}` : `${baseUrl}/interface`;
}

/**
 * Prévient toute l'équipe (administrateurs, sauf l'auteur) : cloche, alerte en direct et alerte des appareils.
 * Plus d'e-mail par événement : le seul e-mail de l'équipe est le récap de 8 h (lib/notifications/team-digest.ts).
 * `_emailDetails` est conservé pour les appels existants et n'est plus utilisé.
 */
export async function createNotificationForAllUsers(
  type: NotificationType,
  targetType: string | null,
  targetId: string | null,
  createdById: string | null,
  metadata?: Record<string, any>,
  _emailDetails?: NotificationEmailDetails
) {
  await notifyTeam({ type, targetType, targetId, actorId: createdById, metadata });
}

/**
 * Crée une notification pour un utilisateur précis (le notaire d'un dossier), avec son e-mail.
 */
export async function createNotificationForUser(
  type: NotificationType,
  recipientId: string,
  targetType: string | null,
  targetId: string | null,
  createdById: string | null,
  metadata?: Record<string, any>
) {
  const user = await prisma.user.findUnique({
    where: { id: recipientId },
    select: { id: true, email: true, name: true },
  });

  if (!user) {
    return;
  }

  await prisma.notification.create({
    data: {
      type,
      targetType,
      targetId,
      createdById,
      recipientId,
      metadata: metadata || undefined,
      level: describeNotification({ type, targetType, targetId, metadata }).level,
    },
  });

  if (user.email) {
    try {
      await triggerNotificationEmail({
        to: user.email,
        userName: user.name,
        notificationMessage: getNotificationMessageText(type, targetType, targetId, metadata),
        interfaceUrl: getNotificationInterfaceLink(type, targetType, targetId, metadata),
      });
    } catch (error) {
      console.error(`Erreur lors du déclenchement de l'email à ${user.email}:`, error);
    }
  }
}
