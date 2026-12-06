"use server";

/**
 * Notifications de l'équipe (espace /interface) : la cloche, « Je m'en occupe », « Traité », et les réglages
 * (appareils qui reçoivent les alertes et leurs heures calmes, familles, récap du matin).
 */
import { z } from "zod";
import { Role, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth-helpers";
import { ALERT_KINDS, describeNotification, HIDDEN_TYPES, type NotificationIcon, type NotificationLevel } from "@/lib/notifications/catalog";
import { publishTeamEvent } from "@/lib/notifications/notify";
import { DEFAULT_PREFERENCE, pushConfigured, sendPushToUsers } from "@/lib/notifications/push";

type Fail = { success: false; error: string };

export type TeamTab = "todo" | "all" | "good";

export interface TeamNotificationItem {
  id: string;
  eventKey: string;
  type: string;
  title: string;
  body: string;
  level: NotificationLevel;
  icon: NotificationIcon;
  href: string | null;
  actionLabel: string | null;
  isRead: boolean;
  createdAt: string;
  resolved: boolean;
  claimedByName: string | null;
  claimedByMe: boolean;
}

async function requireAdmin() {
  return requireRole([Role.ADMINISTRATEUR]);
}

const visible: Prisma.NotificationWhereInput = { type: { notIn: [...HIDDEN_TYPES] as any } };
const todoWhere: Prisma.NotificationWhereInput = { resolvedAt: null, level: { in: ["TODO", "URGENT"] } };

function toItem(row: any, userId: string): TeamNotificationItem {
  const view = describeNotification({
    type: row.type,
    targetType: row.targetType,
    targetId: row.targetId,
    metadata: row.metadata,
    createdBy: row.createdBy,
  });
  return {
    id: row.id,
    eventKey: row.eventKey ?? row.id,
    type: row.type,
    title: view.title,
    body: view.body,
    level: (row.level as NotificationLevel) ?? view.level,
    icon: view.icon,
    href: view.href,
    actionLabel: view.actionLabel,
    isRead: row.isRead,
    createdAt: row.createdAt.toISOString(),
    resolved: !!row.resolvedAt,
    claimedByName: row.claimedByName ?? null,
    claimedByMe: !!row.claimedById && row.claimedById === userId,
  };
}

/** Compteurs de la cloche : choses à faire (pastille) et non lues. */
export async function getTeamNotificationCounts(): Promise<{ todo: number; unread: number }> {
  const user = await requireAdmin();
  const [todo, unread] = await Promise.all([
    prisma.notification.count({ where: { recipientId: user.id, ...visible, ...todoWhere } }),
    prisma.notification.count({ where: { recipientId: user.id, ...visible, isRead: false } }),
  ]);
  return { todo, unread };
}

/** Une page de notifications pour un onglet de la cloche. */
export async function getTeamNotifications(input: { tab: TeamTab; cursor?: string | null; take?: number }): Promise<{
  items: TeamNotificationItem[];
  nextCursor: string | null;
  todo: number;
  unread: number;
}> {
  const user = await requireAdmin();
  const take = Math.min(Math.max(input.take ?? 25, 5), 50);
  const where: Prisma.NotificationWhereInput = {
    recipientId: user.id,
    ...visible,
    ...(input.tab === "todo" ? todoWhere : input.tab === "good" ? { level: "GOOD" } : {}),
  };
  const rows = await prisma.notification.findMany({
    where,
    include: { createdBy: { select: { name: true, email: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: take + 1,
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, take);
  let items = page.map((row) => toItem(row, user.id));
  // « À faire » : l'urgent d'abord.
  if (input.tab === "todo") items = [...items.filter((i) => i.level === "URGENT"), ...items.filter((i) => i.level !== "URGENT")];
  const counts = await getTeamNotificationCounts();
  return { items, nextCursor: rows.length > take ? page[page.length - 1].id : null, ...counts };
}

/** Lue (clic sur la notification). */
export async function markTeamNotificationRead(id: string): Promise<{ success: true } | Fail> {
  const user = await requireAdmin();
  await prisma.notification.updateMany({ where: { id, recipientId: user.id, isRead: false }, data: { isRead: true, readAt: new Date() } });
  return { success: true };
}

export async function markAllTeamNotificationsRead(): Promise<{ success: true }> {
  const user = await requireAdmin();
  await prisma.notification.updateMany({ where: { recipientId: user.id, isRead: false }, data: { isRead: true, readAt: new Date() } });
  return { success: true };
}

/** « Je m'en occupe » : toute l'équipe voit qui a pris la notification. */
export async function claimTeamNotification(eventKey: string): Promise<{ success: true; claimedByName: string } | Fail> {
  const user = await requireAdmin();
  const parsed = z.string().min(1).max(200).safeParse(eventKey);
  if (!parsed.success) return { success: false, error: "Notification introuvable" };
  const name = user.name || user.email?.split("@")[0] || "Un collègue";
  const taken = await prisma.notification.findFirst({
    where: { eventKey, claimedById: { not: null }, NOT: { claimedById: user.id } },
    select: { claimedByName: true },
  });
  if (taken) return { success: false, error: `${taken.claimedByName || "Un collègue"} s'en occupe déjà.` };
  const done = await prisma.notification.updateMany({
    where: { eventKey },
    data: { claimedById: user.id, claimedByName: name, claimedAt: new Date() },
  });
  if (done.count === 0) return { success: false, error: "Notification introuvable" };
  await publishTeamEvent({ kind: "updated", eventKey, claimedByName: name });
  return { success: true, claimedByName: name };
}

/** Rendre la notification (plus personne ne s'en occupe). */
export async function releaseTeamNotification(eventKey: string): Promise<{ success: true } | Fail> {
  const user = await requireAdmin();
  await prisma.notification.updateMany({ where: { eventKey, claimedById: user.id }, data: { claimedById: null, claimedByName: null, claimedAt: null } });
  await publishTeamEvent({ kind: "updated", eventKey, claimedByName: null });
  return { success: true };
}

/** « Traité » à la main : la notification sort de « À faire » pour toute l'équipe. */
export async function resolveTeamNotification(eventKey: string): Promise<{ success: true } | Fail> {
  const user = await requireAdmin();
  const mine = await prisma.notification.findFirst({ where: { eventKey, recipientId: user.id }, select: { id: true } });
  if (!mine) return { success: false, error: "Notification introuvable" };
  await prisma.notification.updateMany({ where: { eventKey, resolvedAt: null }, data: { resolvedAt: new Date() } });
  await prisma.notification.updateMany({ where: { eventKey, recipientId: user.id, isRead: false }, data: { isRead: true, readAt: new Date() } });
  await publishTeamEvent({ kind: "updated", eventKey, resolved: true });
  return { success: true };
}

// ——— Réglages et appareils ———

export interface TeamDevice {
  id: string;
  label: string;
  createdAt: string;
  lastSuccessAt: string | null;
  endpointHash: string;
  /** Heures calmes de cet appareil (minutes depuis minuit, heure de Paris). */
  quietHours: boolean;
  quietStart: number;
  quietEnd: number;
}

type DeviceRow = { id: string; deviceLabel: string | null; createdAt: Date; lastSuccessAt: Date | null; endpoint: string; quietHours: boolean; quietStart: number; quietEnd: number };

function toDevice(d: DeviceRow): TeamDevice {
  return {
    id: d.id,
    label: d.deviceLabel || "Appareil",
    createdAt: d.createdAt.toISOString(),
    lastSuccessAt: d.lastSuccessAt?.toISOString() ?? null,
    endpointHash: endpointHash(d.endpoint),
    quietHours: d.quietHours,
    quietStart: d.quietStart,
    quietEnd: d.quietEnd,
  };
}

export interface TeamNotificationSettings {
  pushReady: boolean;
  publicKey: string | null;
  preference: {
    money: boolean;
    clients: boolean;
    notaire: boolean;
    site: boolean;
    colleagues: "CLOCHE" | "ALERTE" | "RIEN";
    quietHours: boolean;
    quietStart: number;
    quietEnd: number;
    morningDigest: boolean;
    /** Choix ligne par ligne (seulement les lignes changées) ; voir ALERT_KINDS. */
    alertKinds: Record<string, boolean>;
  };
  devices: TeamDevice[];
}

/** Repère court d'un appareil, comparé dans le navigateur pour savoir si « cet appareil » est déjà inscrit. */
function endpointHash(endpoint: string): string {
  let h = 0;
  for (let i = 0; i < endpoint.length; i++) h = (h * 31 + endpoint.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export async function getTeamNotificationSettings(): Promise<TeamNotificationSettings> {
  const user = await requireAdmin();
  const [pref, devices] = await Promise.all([
    prisma.notificationPreference.findUnique({ where: { userId: user.id } }),
    prisma.pushSubscription.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
  ]);
  const p = pref ?? DEFAULT_PREFERENCE;
  return {
    pushReady: pushConfigured(),
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null,
    preference: {
      money: p.money,
      clients: p.clients,
      notaire: p.notaire,
      site: p.site,
      colleagues: (["CLOCHE", "ALERTE", "RIEN"].includes(p.colleagues) ? p.colleagues : "CLOCHE") as "CLOCHE" | "ALERTE" | "RIEN",
      quietHours: p.quietHours,
      quietStart: p.quietStart,
      quietEnd: p.quietEnd,
      morningDigest: p.morningDigest,
      alertKinds: cleanKinds(p.alertKinds),
    },
    devices: devices.map(toDevice),
  };
}

const KIND_KEYS = new Set(ALERT_KINDS.map((k) => k.key));

/** Garde seulement les lignes connues, à vrai ou faux. */
function cleanKinds(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([k, v]) => KIND_KEYS.has(k) && typeof v === "boolean")) as Record<string, boolean>;
}

const minutes = z.number().int().min(0).max(24 * 60 - 1);
const preferenceSchema = z
  .object({
    money: z.boolean(),
    clients: z.boolean(),
    notaire: z.boolean(),
    site: z.boolean(),
    colleagues: z.enum(["CLOCHE", "ALERTE", "RIEN"]),
    quietHours: z.boolean(),
    quietStart: minutes,
    quietEnd: minutes,
    morningDigest: z.boolean(),
    alertKinds: z.record(z.string().max(40), z.boolean()).refine((v) => Object.keys(v).every((k) => KIND_KEYS.has(k)), "Ligne inconnue"),
  })
  .partial();

export async function saveTeamNotificationPreference(data: unknown): Promise<{ success: true } | Fail> {
  const user = await requireAdmin();
  const parsed = preferenceSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: "Réglage invalide" };
  await prisma.notificationPreference.upsert({
    where: { userId: user.id },
    // Première sauvegarde : partir des réglages par défaut de l'application (la base met encore les heures calmes à oui).
    create: { userId: user.id, quietHours: DEFAULT_PREFERENCE.quietHours, ...parsed.data },
    update: parsed.data,
  });
  return { success: true };
}

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(500), auth: z.string().min(4).max(200) }),
  deviceLabel: z.string().trim().max(60).optional().nullable(),
  userAgent: z.string().max(400).optional().nullable(),
});

/** Inscrit l'appareil (navigateur) de la personne pour recevoir les alertes. */
export async function saveTeamPushSubscription(data: unknown): Promise<{ success: true; device: TeamDevice } | Fail> {
  const user = await requireAdmin();
  const parsed = subscriptionSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: "Appareil non reconnu" };
  const { endpoint, keys, deviceLabel, userAgent } = parsed.data;
  const saved = await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { userId: user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth, deviceLabel: deviceLabel || null, userAgent: userAgent || null },
    update: { userId: user.id, p256dh: keys.p256dh, auth: keys.auth, userAgent: userAgent || null, failureCount: 0, ...(deviceLabel ? { deviceLabel } : {}) },
  });
  return { success: true, device: toDevice(saved) };
}

/** Retire un appareil (le sien seulement). */
export async function removeTeamPushDevice(input: { id?: string; endpoint?: string }): Promise<{ success: true } | Fail> {
  const user = await requireAdmin();
  if (!input.id && !input.endpoint) return { success: false, error: "Appareil introuvable" };
  await prisma.pushSubscription.deleteMany({ where: { userId: user.id, ...(input.id ? { id: input.id } : { endpoint: input.endpoint }) } });
  return { success: true };
}

export async function renameTeamPushDevice(input: { id: string; label: string }): Promise<{ success: true } | Fail> {
  const user = await requireAdmin();
  const label = String(input.label ?? "").trim().slice(0, 60);
  if (!label) return { success: false, error: "Indiquez un nom" };
  await prisma.pushSubscription.updateMany({ where: { id: input.id, userId: user.id }, data: { deviceLabel: label } });
  return { success: true };
}

const deviceQuietSchema = z.object({
  id: z.string().min(1).max(40),
  quietHours: z.boolean().optional(),
  quietStart: minutes.optional(),
  quietEnd: minutes.optional(),
});

/** Heures calmes d'un appareil (le sien seulement). */
export async function saveTeamDeviceQuietHours(data: unknown): Promise<{ success: true } | Fail> {
  const user = await requireAdmin();
  const parsed = deviceQuietSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: "Réglage invalide" };
  const { id, ...quiet } = parsed.data;
  const updated = await prisma.pushSubscription.updateMany({ where: { id, userId: user.id }, data: quiet });
  if (updated.count === 0) return { success: false, error: "Appareil introuvable" };
  return { success: true };
}

/** Alerte de test sur tous les appareils de la personne (ignore réglages et heures calmes). */
export async function sendTeamTestAlert(): Promise<{ success: true; sent: number } | Fail> {
  const user = await requireAdmin();
  if (!pushConfigured()) return { success: false, error: "Les alertes ne sont pas configurées sur ce serveur (clés manquantes)." };
  const devices = await prisma.pushSubscription.count({ where: { userId: user.id } });
  if (devices === 0) return { success: false, error: "Aucun appareil n'est inscrit. Activez d'abord les alertes sur cet appareil." };
  const result = await sendPushToUsers(
    [user.id],
    {
      title: "Alerte de test",
      body: "Les alertes BailNotarie arrivent bien sur cet appareil.",
      url: "/interface/notifications",
      tag: `TEST:${user.id}`,
      level: "TODO",
      family: "clients",
    },
    { force: true },
  );
  if (result.sent === 0) return { success: false, error: "L'alerte n'a pu être envoyée à aucun appareil. Réactivez les alertes sur cet appareil." };
  return { success: true, sent: result.sent };
}
