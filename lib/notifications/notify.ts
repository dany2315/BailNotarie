// Module serveur : création des notifications de l'équipe, alerte en direct (Pusher) et alerte des appareils (Web Push).
import { randomUUID } from "crypto";
import { NotificationType, Role, type Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { describeNotification, notificationKind, type NotificationView } from "@/lib/notifications/catalog";
import { sendPushToUsers } from "@/lib/notifications/push";

/** Canal Pusher réservé aux administrateurs (voir app/api/pusher/auth). */
export const TEAM_CHANNEL = "private-admins";

type Db = PrismaClient | Prisma.TransactionClient;

export interface TeamNotificationInput {
  type: NotificationType;
  targetType?: string | null;
  targetId?: string | null;
  /** Membre de l'équipe à l'origine de l'événement : il ne reçoit pas sa propre notification. */
  actorId?: string | null;
  metadata?: Record<string, unknown>;
  /**
   * Identifiant de l'événement. Avec `dedupe`, rien n'est créé tant qu'une notification de même clé n'est pas traitée ;
   * avec `dedupe: "ever"`, jamais deux fois la même clé (vérifications du matin : « Traité » à la main reste traité).
   */
  eventKey?: string;
  dedupe?: boolean | "ever";
  /** false : cloche seulement, sans alerte sur les appareils. */
  push?: boolean;
  /** Seulement ces personnes (parmi les administrateurs) : mention dans une note. */
  recipientIds?: string[];
}

/** Message temps réel envoyé à la cloche et au toast. */
export interface TeamRealtimeMessage {
  kind: "created" | "updated";
  eventKey: string;
  recipientIds?: string[];
  view?: Pick<NotificationView, "title" | "body" | "level" | "href" | "actionLabel" | "icon">;
  claimedByName?: string | null;
  resolved?: boolean;
}

export async function publishTeamEvent(message: TeamRealtimeMessage): Promise<void> {
  try {
    const { pusherServer } = await import("@/lib/pusher");
    await pusherServer.trigger(TEAM_CHANNEL, "notification", message);
  } catch (error) {
    console.error("[notifications] envoi temps réel impossible", error);
  }
}

async function actorName(actorId: string | null | undefined): Promise<string | null> {
  if (!actorId) return null;
  const user = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true, email: true } });
  return user?.name || user?.email?.split("@")[0] || null;
}

/** Nom affiché d'un client (personne principale ou société). Copie locale : évite une dépendance circulaire avec le journal des dossiers. */
function getClientDisplayName(client: any): string | null {
  if (!client) return null;
  const person = client.persons?.[0];
  const name = [person?.firstName, person?.lastName].filter(Boolean).join(" ").trim();
  return name || client.entreprise?.legalName || client.entreprise?.name || person?.email || client.entreprise?.email || null;
}

const clientNameSelect = {
  type: true,
  persons: { orderBy: { isPrimary: "desc" as const }, take: 1, select: { firstName: true, lastName: true, email: true } },
  entreprise: { select: { legalName: true, name: true, email: true } },
};

/** « commune raccordée » ou « Léa Martin : commune non raccordée, acte pas fourni ». */
async function birthCertificateDigest(clientId: string): Promise<string | null> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      type: true,
      persons: {
        orderBy: { isPrimary: "desc" },
        select: { id: true, firstName: true, lastName: true, birthPlace: true, documents: { where: { archivedAt: null }, select: { kind: true } } },
      },
    },
  });
  if (client?.type !== "PERSONNE_PHYSIQUE") return null;
  const { birthCertificates } = await import("@/lib/comedec");
  const items = await birthCertificates(client.persons);
  const words = { CONNECTED: "commune raccordée", NOT_CONNECTED: "commune non raccordée", ABROAD: "né(e) à l'étranger", UNKNOWN: "commune à vérifier" };
  return items
    .map((item) => `${items.length > 1 ? `${item.personName}, ` : ""}${words[item.state]}${item.state === "CONNECTED" ? "" : item.provided ? ", acte fourni" : ", acte pas fourni"}`)
    .join(" ; ") || null;
}

/**
 * Complète les données d'une notification avec ce que la phrase doit citer : le nom du client et l'adresse du
 * logement. Les appels n'ont ainsi pas à tout fournir ; ce qu'ils donnent déjà n'est jamais remplacé.
 */
async function enrichMetadata(input: TeamNotificationInput, metadata: Record<string, unknown>): Promise<void> {
  try {
    const clientId = input.targetType === "CLIENT" ? input.targetId : typeof metadata.clientId === "string" ? metadata.clientId : null;
    if (!metadata.clientName && clientId && !String(input.type).endsWith("_DELETED")) {
      const client = await prisma.client.findUnique({ where: { id: clientId }, select: clientNameSelect });
      const name = getClientDisplayName(client as any);
      if (name) metadata.clientName = name;
    }

    const bailId = input.targetType === "BAIL" ? input.targetId : typeof metadata.bailId === "string" ? metadata.bailId : null;
    if (bailId && !metadata.deleted && (!metadata.propertyLabel || !metadata.ownerName)) {
      const bail = await prisma.bail.findUnique({
        where: { id: bailId },
        select: {
          property: { select: { label: true, fullAddress: true } },
          parties: { where: { profilType: "PROPRIETAIRE" }, take: 1, select: clientNameSelect },
        },
      });
      if (bail) {
        const address = bail.property?.fullAddress || bail.property?.label || null;
        if (!metadata.propertyLabel && !metadata.bailPropertyLabel && address && address !== "À compléter") metadata.propertyLabel = address;
        if (!metadata.ownerName) {
          const owner = getClientDisplayName(bail.parties[0] as any);
          if (owner) metadata.ownerName = owner;
        }
      }
    }
    // Formulaire reçu : acte de naissance à prévoir ou non, selon la commune de naissance.
    if (input.type === NotificationType.INTAKE_SUBMITTED && clientId && !metadata.birthCertificates) {
      const digest = await birthCertificateDigest(clientId);
      if (digest) metadata.birthCertificates = digest;
    }
    // « Dossier complet » remplace le dernier « Formulaire reçu » : il en reprend le résultat des diagnostics.
    if (input.type === NotificationType.BAIL_STATUS_CHANGED && metadata.newStatus === "PENDING_VALIDATION" && !metadata.diagnostics && bailId) {
      const bail = await prisma.bail.findUnique({ where: { id: bailId }, select: { propertyId: true } });
      if (bail?.propertyId) {
        const { diagnosticsDigest } = await import("@/lib/diagnostics/run");
        const digest = await diagnosticsDigest(bail.propertyId);
        if (digest) metadata.diagnostics = digest;
      }
    }
  } catch (error) {
    console.error("[notifications] données complémentaires introuvables", error);
  }
}

/**
 * Prévient l'équipe : une ligne par administrateur (sauf l'auteur), puis la cloche en direct et les appareils.
 * Ne bloque jamais l'action qui l'appelle : une erreur d'envoi est seulement journalisée.
 */
export async function notifyTeam(input: TeamNotificationInput): Promise<{ created: number; eventKey: string | null }> {
  const metadata: Record<string, unknown> = { ...(input.metadata ?? {}) };
  if (input.actorId && !metadata.actorName) metadata.actorName = await actorName(input.actorId);
  await enrichMetadata(input, metadata);

  const view = describeNotification({ type: input.type, targetType: input.targetType, targetId: input.targetId, metadata });
  if (view.hidden) return { created: 0, eventKey: null };
  if (await coveredByCompleteDossier(input, metadata)) return { created: 0, eventKey: null };

  const eventKey = input.eventKey ?? `${input.type}:${randomUUID()}`;
  if (input.dedupe) {
    // « À faire » : pas de doublon tant que la précédente n'est pas traitée. « Pour info » et « Bonne nouvelle »
    // (traitées dès leur création) : une seule fois pour cet événement.
    const informative = view.level === "INFO" || view.level === "GOOD";
    const once = informative || input.dedupe === "ever";
    const open = await prisma.notification.findFirst({ where: { eventKey, ...(once ? {} : { resolvedAt: null }) }, select: { id: true } });
    if (open) return { created: 0, eventKey };
  }

  const recipients = await prisma.user.findMany({
    where: {
      role: Role.ADMINISTRATEUR,
      ...(input.recipientIds ? { id: { in: input.recipientIds.filter((id) => id !== input.actorId) } } : input.actorId ? { id: { not: input.actorId } } : {}),
    },
    select: { id: true },
  });
  if (recipients.length === 0) return { created: 0, eventKey };
  const recipientIds = recipients.map((r) => r.id);

  await prisma.notification.createMany({
    data: recipientIds.map((recipientId) => ({
      type: input.type,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      createdById: input.actorId ?? null,
      recipientId,
      metadata: metadata as Prisma.InputJsonValue,
      level: view.level,
      eventKey,
      // « Pour info » et « Bonne nouvelle » n'attendent aucune action : jamais dans « À faire ».
      resolvedAt: view.level === "INFO" || view.level === "GOOD" ? new Date() : null,
    })),
  });

  await resolveFollowUps(input, metadata);

  await publishTeamEvent({
    kind: "created",
    eventKey,
    recipientIds,
    view: { title: view.title, body: view.body, level: view.level, href: view.href, actionLabel: view.actionLabel, icon: view.icon },
  });

  if (input.push === false) return { created: recipientIds.length, eventKey };
  try {
    const push = await sendPushToUsers(recipientIds, {
      title: view.title,
      body: view.body,
      url: view.href,
      tag: eventKey,
      level: view.level,
      family: view.family,
      alert: view.alert,
      kind: notificationKind({ type: input.type, targetType: input.targetType, targetId: input.targetId, metadata }),
    });
    if (push.sent > 0) await prisma.notification.updateMany({ where: { eventKey }, data: { pushedAt: new Date() } });
  } catch (error) {
    console.error("[notifications] alerte des appareils impossible", error);
  }

  return { created: recipientIds.length, eventKey };
}

/**
 * « Formulaire reçu » quand ce formulaire était le dernier : le dossier est déjà passé à « à vérifier » et
 * « Dossier complet » le dit seul (une notification au lieu de deux).
 */
async function coveredByCompleteDossier(input: TeamNotificationInput, metadata: Record<string, unknown>): Promise<boolean> {
  if (input.type !== NotificationType.INTAKE_SUBMITTED || typeof metadata.bailId !== "string") return false;
  try {
    const bail = await prisma.bail.findUnique({
      where: { id: metadata.bailId },
      select: {
        status: true,
        property: { select: { completionStatus: true } },
        parties: { select: { profilType: true, completionStatus: true } },
      },
    });
    if (!bail) return false;
    if (!["DRAFT", "AWAITING_TENANT", "AWAITING_TENANT_FORM"].includes(bail.status)) return true;
    // Le statut du dossier est recalculé juste après (en différé) : même règle que lib/utils/completion-status.ts,
    // propriétaire, locataire et bien tous « à vérifier » = le dossier passe à « à vérifier ».
    const owner = bail.parties.find((p) => p.profilType === "PROPRIETAIRE");
    const tenant = bail.parties.find((p) => p.profilType === "LOCATAIRE");
    return (
      (bail.status === "DRAFT" || bail.status === "AWAITING_TENANT_FORM") &&
      owner?.completionStatus === "PENDING_CHECK" &&
      tenant?.completionStatus === "PENDING_CHECK" &&
      bail.property?.completionStatus === "PENDING_CHECK"
    );
  } catch {
    return false;
  }
}

/** Ce qu'une nouvelle notification rend caduc : un formulaire reçu referme « jamais ouvert », etc. */
async function resolveFollowUps(input: TeamNotificationInput, metadata: Record<string, unknown>): Promise<void> {
  const before = new Date(Date.now() - 1);
  try {
    if (input.type === NotificationType.INTAKE_SUBMITTED && input.targetId) {
      await resolveTeamNotifications({ eventKeys: [`INTAKE_NOT_OPENED:${input.targetId}`, `INTAKE_STARTED_NOT_SUBMITTED:${input.targetId}`], before });
    }
    if (input.type === NotificationType.COMPLEMENT_SUBMITTED && typeof metadata.requestId === "string") {
      await resolveTeamNotifications({ eventKeys: [`COMPLEMENT_NO_ANSWER:${metadata.requestId}`], before });
    }
    if (input.type === NotificationType.PAYMENT_RECEIVED) {
      const types = [NotificationType.PAYMENT_FAILED, NotificationType.PAYMENT_OVERDUE];
      if (typeof metadata.bailId === "string") await resolveTeamNotifications({ bailId: metadata.bailId, types, before });
      if (typeof metadata.intakeLinkId === "string") await resolveTeamNotifications({ metadataEquals: ["intakeLinkId", metadata.intakeLinkId], types, before });
    }
  } catch (error) {
    console.error("[notifications] fermeture des alertes liées impossible", error);
  }
}

/** Comme notifyTeam, sans jamais lever d'erreur (à appeler après une action déjà réussie). */
export async function notifyTeamSafely(input: TeamNotificationInput): Promise<void> {
  try {
    await notifyTeam(input);
  } catch (error) {
    console.error(`[notifications] ${input.type} non créée`, error);
  }
}

/**
 * L'action attendue a été faite : les notifications « À faire » concernées sortent de l'onglet, pour toute l'équipe.
 * On cible un dossier (bailId : cible BAIL ou données qui citent ce dossier), une cible précise, ou des clés d'événement.
 */
export async function resolveTeamNotifications(
  scope: {
    bailId?: string;
    targetType?: string;
    targetId?: string;
    eventKeys?: string[];
    /** Notifications dont les données contiennent cette valeur (ex. ["requestId", id]). */
    metadataEquals?: [string, string];
    types?: NotificationType[];
    /** Seulement les notifications créées avant ce moment (une action qui en crée aussitôt une nouvelle ne la referme pas). */
    before?: Date;
  },
  db: Db = prisma,
): Promise<number> {
  const or: Prisma.NotificationWhereInput[] = [];
  if (scope.bailId) {
    or.push({ targetType: "BAIL", targetId: scope.bailId });
    or.push({ metadata: { path: ["bailId"], equals: scope.bailId } });
  }
  if (scope.targetType && scope.targetId) or.push({ targetType: scope.targetType, targetId: scope.targetId });
  if (scope.eventKeys?.length) or.push({ eventKey: { in: scope.eventKeys } });
  if (scope.metadataEquals) or.push({ metadata: { path: [scope.metadataEquals[0]], equals: scope.metadataEquals[1] } });
  if (or.length === 0) return 0;

  const where: Prisma.NotificationWhereInput = {
    resolvedAt: null,
    OR: or,
    ...(scope.types?.length ? { type: { in: scope.types } } : {}),
    ...(scope.before ? { createdAt: { lt: scope.before } } : {}),
  };
  const keys = await db.notification.findMany({ where, select: { eventKey: true }, distinct: ["eventKey"] });
  if (keys.length === 0) return 0;
  const done = await db.notification.updateMany({ where, data: { resolvedAt: new Date() } });
  for (const { eventKey } of keys) if (eventKey) void publishTeamEvent({ kind: "updated", eventKey, resolved: true });
  return done.count;
}

/** Comme resolveTeamNotifications, sans jamais lever d'erreur. */
export async function resolveTeamNotificationsSafely(
  scope: Parameters<typeof resolveTeamNotifications>[0],
  db: Db = prisma,
): Promise<void> {
  try {
    await resolveTeamNotifications(scope, db);
  } catch (error) {
    console.error("[notifications] résolution impossible", error);
  }
}
