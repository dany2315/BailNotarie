import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth-helpers";
import { BailAuditEventType, BailStatus, NotificationType, Role, Prisma, type PrismaClient } from "@prisma/client";

type PrismaLike = PrismaClient | Prisma.TransactionClient;

type Actor = {
  id?: string | null;
  name?: string | null;
  email?: string | null;
};

export function getActorName(actor?: Actor | null) {
  return actor?.name || actor?.email || "BailNotarie";
}

export function getClientDisplayName(client?: {
  type?: string | null;
  persons?: Array<{ firstName?: string | null; lastName?: string | null; email?: string | null }>;
  entreprise?: { legalName?: string | null; name?: string | null; email?: string | null } | null;
} | null) {
  if (!client) return null;

  const primaryPerson = client.persons?.[0];
  const personName = [primaryPerson?.firstName, primaryPerson?.lastName].filter(Boolean).join(" ").trim();

  return (
    personName ||
    primaryPerson?.email ||
    client.entreprise?.legalName ||
    client.entreprise?.name ||
    client.entreprise?.email ||
    null
  );
}

/**
 * Nom à mettre après « Bonjour » dans un e-mail : la société pour une personne morale, sinon la
 * personne principale. Jamais l'adresse e-mail : sans nom connu, l'e-mail dit simplement « Bonjour, ».
 */
export function getClientGreetingName(client?: {
  type?: string | null;
  persons?: Array<{ firstName?: string | null; lastName?: string | null }>;
  entreprise?: { legalName?: string | null; name?: string | null } | null;
} | null): string | null {
  if (!client) return null;
  const primaryPerson = client.persons?.[0];
  const personName = [primaryPerson?.firstName, primaryPerson?.lastName].filter(Boolean).join(" ").trim();
  const companyName = (client.entreprise?.legalName || client.entreprise?.name || "").trim();
  if (client.type === "PERSONNE_MORALE") return companyName || personName || null;
  return personName || companyName || null;
}

export async function createBailAuditLog(
  data: {
    bailId: string;
    eventType: BailAuditEventType;
    actorId?: string | null;
    actorName?: string | null;
    fromStatus?: BailStatus | null;
    toStatus?: BailStatus | null;
    tenantId?: string | null;
    tenantName?: string | null;
    notaireId?: string | null;
    notaireName?: string | null;
    createdAt?: Date;
  },
  tx: PrismaLike = prisma
) {
  const at = new Date();
  const created = await tx.bailAuditLog.create({
    data: {
      bailId: data.bailId,
      eventType: data.eventType,
      actorId: data.actorId || null,
      actorName: data.actorName || "BailNotarie",
      fromStatus: data.fromStatus || null,
      toStatus: data.toStatus || null,
      tenantId: data.tenantId || null,
      tenantName: data.tenantName || null,
      notaireId: data.notaireId || null,
      notaireName: data.notaireName || null,
      createdAt: data.createdAt,
    },
  });
  // Notifications de l'équipe devenues sans objet (sans attendre, et sans jamais bloquer l'écriture du journal).
  void closeTeamNotificationsFor(data.bailId, data.eventType, at);
  return created;
}

/** Ce qu'un événement du dossier rend caduc dans les notifications « À faire » de l'équipe. */
async function closeTeamNotificationsFor(bailId: string, eventType: BailAuditEventType, before: Date) {
  const { resolveTeamNotificationsSafely } = await import("@/lib/notifications/notify");
  const types: NotificationType[] = [NotificationType.DOSSIER_STALLED];
  if (eventType === BailAuditEventType.STATUS_CHANGED) {
    types.push(
      NotificationType.BAIL_STATUS_CHANGED,
      NotificationType.INTAKE_SUBMITTED,
      NotificationType.NOTAIRE_STALLED,
      NotificationType.INTAKE_NOT_OPENED,
      NotificationType.INTAKE_STARTED_NOT_SUBMITTED,
    );
  }
  if (eventType === BailAuditEventType.NOTAIRE_ASSIGNED) types.push(NotificationType.BAIL_STATUS_CHANGED);
  if (eventType === BailAuditEventType.PAYMENT_RECEIVED) types.push(NotificationType.PAYMENT_FAILED, NotificationType.PAYMENT_OVERDUE);
  if (eventType === BailAuditEventType.TENANT_FORM_SUBMITTED) types.push(NotificationType.INTAKE_NOT_OPENED, NotificationType.INTAKE_STARTED_NOT_SUBMITTED);
  await resolveTeamNotificationsSafely({ bailId, types, before });
}

export async function getBailAuditLogs(bailId: string) {
  await requireRole([Role.ADMINISTRATEUR, Role.OPERATEUR, Role.REVIEWER]);

  return prisma.bailAuditLog.findMany({
    where: { bailId },
    orderBy: { createdAt: "desc" },
  });
}
