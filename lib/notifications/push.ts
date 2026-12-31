// Module serveur : envoi des alertes Web Push aux appareils de l'équipe (téléphone, ordinateur).
import webpush from "web-push";
import { prisma } from "@/lib/prisma";
import { ALERT_KINDS, type NotificationFamily, type NotificationLevel } from "@/lib/notifications/catalog";

export interface PushPayload {
  title: string;
  body: string;
  /** Page à ouvrir au clic. */
  url: string | null;
  /** Même tag = l'alerte remplace la précédente sur l'appareil au lieu de s'empiler. */
  tag: string;
  level: NotificationLevel;
  family: NotificationFamily;
  /** « Pour info » qui alerte quand même (inscription sur le site, commentaire du blog, mention dans une note). */
  alert?: boolean;
  /** Ligne des réglages (« Réglages des alertes ») dont dépend cette alerte. */
  kind?: string | null;
}

let configured: boolean | null = null;

/** Clés VAPID présentes et valides ? Sans elles, aucune alerte n'est envoyée (le reste fonctionne). */
export function pushConfigured(): boolean {
  if (configured !== null) return configured;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return (configured = false);
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:support@bailnotarie.fr", publicKey, privateKey);
    configured = true;
  } catch (error) {
    console.error("[push] clés VAPID invalides", error);
    configured = false;
  }
  return configured;
}

/** Minutes écoulées depuis minuit, heure de Paris. */
export function parisMinutes(date = new Date()): number {
  const parts = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

export type QuietHours = { quietHours: boolean; quietStart: number; quietEnd: number };

/** Heures calmes : entre quietStart et quietEnd (qui peut passer minuit). */
export function inQuietHours(pref: { quietHours: boolean; quietStart: number; quietEnd: number }, date = new Date()): boolean {
  if (!pref.quietHours) return false;
  const now = parisMinutes(date);
  const { quietStart: start, quietEnd: end } = pref;
  if (start === end) return false;
  return start < end ? now >= start && now < end : now >= start || now < end;
}

export const DEFAULT_PREFERENCE = {
  money: true,
  clients: true,
  notaire: true,
  site: true,
  colleagues: "CLOCHE",
  // Heures calmes : réglées appareil par appareil (PushSubscription) ; ces colonnes du compte ne servent plus.
  quietHours: false,
  quietStart: 20 * 60,
  quietEnd: 8 * 60,
  morningDigest: true,
  alertKinds: {},
} as const;

type Preference = {
  money: boolean;
  clients: boolean;
  notaire: boolean;
  site: boolean;
  colleagues: string;
  quietHours: boolean;
  quietStart: number;
  quietEnd: number;
  /** Choix ligne par ligne ({ "payment-received": false, … }) ; une ligne absente suit son réglage par défaut. */
  alertKinds?: unknown;
};

const KIND_DEFAULTS = new Map(ALERT_KINDS.map((k) => [k.key, k.on]));

/** La ligne sonne-t-elle pour cette personne (son choix, sinon le réglage par défaut) ? */
export function kindOn(pref: { alertKinds?: unknown }, key: string): boolean {
  const choices = pref.alertKinds && typeof pref.alertKinds === "object" ? (pref.alertKinds as Record<string, unknown>) : {};
  return typeof choices[key] === "boolean" ? (choices[key] as boolean) : (KIND_DEFAULTS.get(key) ?? false);
}

/**
 * Cette personne veut-elle une alerte pour cette notification, maintenant, sur cet appareil ? Sans `quiet`, seuls ses
 * choix comptent (pas les heures calmes).
 */
export function wantsAlert(
  pref: Preference,
  payload: Pick<PushPayload, "level" | "family" | "alert" | "kind">,
  quiet: QuietHours | null = null,
  date = new Date(),
): boolean {
  if (payload.family === "colleagues") {
    // Une mention vous est adressée : elle alerte même si les actions des collègues restent dans la cloche.
    if (pref.colleagues !== "ALERTE" && !payload.alert) return false;
  } else if (!pref[payload.family]) {
    return false;
  }
  if (payload.kind && KIND_DEFAULTS.has(payload.kind)) {
    if (!kindOn(pref, payload.kind)) return false;
  } else if (payload.level === "INFO" && payload.family !== "colleagues" && !payload.alert) {
    return false;
  }
  if (quiet && payload.level !== "URGENT" && inQuietHours(quiet, date)) return false;
  return true;
}

/** Nombre de choses à faire (pastille de l'icône de l'appli). */
async function todoCount(userId: string): Promise<number> {
  return prisma.notification.count({
    where: { recipientId: userId, resolvedAt: null, level: { in: ["TODO", "URGENT"] } },
  });
}

/**
 * Envoie l'alerte aux appareils des personnes qui la veulent. `force` ignore les réglages et les heures calmes
 * (alerte de test, récap du matin, rattrapage des heures calmes) ; `deviceIds` limite l'envoi à ces appareils.
 * Les appareils qui n'existent plus (désinstallés, autorisation retirée) sont supprimés.
 */
export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload,
  options: { force?: boolean; deviceIds?: string[]; /** Un appel : tout de suite, et plus rien après quelques secondes. */ ttl?: number } = {},
): Promise<{ sent: number; skipped: number; failed: number }> {
  const result = { sent: 0, skipped: 0, failed: 0 };
  if (userIds.length === 0 || !pushConfigured()) return result;

  const [subscriptions, preferences] = await Promise.all([
    prisma.pushSubscription.findMany({ where: { userId: { in: userIds }, ...(options.deviceIds ? { id: { in: options.deviceIds } } : {}) } }),
    prisma.notificationPreference.findMany({ where: { userId: { in: userIds } } }),
  ]);
  const prefByUser = new Map(preferences.map((p) => [p.userId, p]));
  const badgeByUser = new Map<string, number>();

  for (const sub of subscriptions) {
    const pref = prefByUser.get(sub.userId) ?? DEFAULT_PREFERENCE;
    if (!options.force && !wantsAlert(pref, payload, sub)) {
      result.skipped++;
      continue;
    }
    if (!badgeByUser.has(sub.userId)) badgeByUser.set(sub.userId, await todoCount(sub.userId));
    const body = JSON.stringify({ ...payload, badge: badgeByUser.get(sub.userId) ?? 0 });
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        body,
        { TTL: options.ttl ?? 60 * 60 * 24, urgency: payload.level === "URGENT" || options.ttl ? "high" : "normal", topic: payload.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined },
      );
      result.sent++;
      await prisma.pushSubscription.update({ where: { id: sub.id }, data: { lastSuccessAt: new Date(), failureCount: 0 } });
    } catch (error: any) {
      result.failed++;
      const status = error?.statusCode;
      if (status === 404 || status === 410) {
        await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
      } else {
        console.error("[push] envoi refusé", status, error?.body || error?.message);
        await prisma.pushSubscription
          .update({ where: { id: sub.id }, data: { failureCount: { increment: 1 } } })
          .catch(() => {});
      }
    }
  }
  return result;
}
