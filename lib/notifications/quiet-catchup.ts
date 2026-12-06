/**
 * Rattrapage des heures calmes, appareil par appareil : quand les heures calmes d'un appareil se terminent, une seule
 * alerte résume ce qui aurait sonné dessus pendant ce temps et n'a pas encore été lu. Rien s'il ne s'est rien passé.
 * L'urgent a déjà sonné (il passe les heures calmes) ; la recherche du matin a son propre récap : ni l'un ni l'autre
 * n'y est repris. Sans rapport avec le récap de 9 h.
 *
 * Appelé au début de chaque heure (les heures calmes se règlent à l'heure près) : la recherche ne regarde que les
 * appareils dont les heures calmes finissent à cette heure-là, et s'arrête là le plus souvent.
 */
import { prisma } from "@/lib/prisma";
import { describeNotification, HIDDEN_TYPES, notificationKind, type NotificationLevel } from "@/lib/notifications/catalog";
import { CHECK_TYPES } from "@/lib/notifications/team-checks";
import { DEFAULT_PREFERENCE, parisMinutes, sendPushToUsers, wantsAlert } from "@/lib/notifications/push";

const MINUTE = 60_000;
const DAY = 24 * 60;

export interface QuietCatchupResult {
  devices: number;
  sent: Array<{ deviceId: string; total: number }>;
}

export async function runQuietCatchup(options: { now?: Date; dryRun?: boolean } = {}): Promise<QuietCatchupResult> {
  const now = options.now ?? new Date();
  const minutes = parisMinutes(now);
  const hour = Math.floor(minutes / 60) * 60;

  const devices = await prisma.pushSubscription.findMany({
    where: { quietHours: true, quietEnd: hour },
    select: { id: true, userId: true, quietStart: true, quietEnd: true },
  });
  const result: QuietCatchupResult = { devices: devices.length, sent: [] };
  if (devices.length === 0) return result;

  const preferences = await prisma.notificationPreference.findMany({ where: { userId: { in: [...new Set(devices.map((d) => d.userId))] } } });
  const prefByUser = new Map(preferences.map((p) => [p.userId, p]));
  const skipTypes = [...CHECK_TYPES, ...HIDDEN_TYPES];

  for (const device of devices) {
    const length = (device.quietEnd - device.quietStart + DAY) % DAY;
    if (length === 0) continue;
    // Les heures calmes qui viennent de se terminer (la tâche peut partir quelques minutes après l'heure).
    const end = new Date(now.getTime() - (minutes - hour) * MINUTE);
    const start = new Date(end.getTime() - length * MINUTE);

    const rows = await prisma.notification.findMany({
      where: {
        recipientId: device.userId,
        isRead: false,
        createdAt: { gte: start, lt: end },
        type: { notIn: skipTypes as any },
        NOT: { level: "URGENT" },
      },
      orderBy: { createdAt: "desc" },
      include: { createdBy: { select: { name: true, email: true } } },
    });

    const pref = prefByUser.get(device.userId) ?? DEFAULT_PREFERENCE;
    const missed = rows
      .map((row) => ({ row, view: describeNotification(row) }))
      .filter(({ row, view }) => {
        if (view.hidden) return false;
        const level = ((row.level as NotificationLevel | null) ?? view.level) as NotificationLevel;
        if (level === "URGENT") return false;
        return wantsAlert(pref, { level, family: view.family, alert: view.alert, kind: notificationKind(row) });
      });
    if (missed.length === 0) continue;

    const total = missed.length;
    const titles = missed.slice(0, 2).map(({ view }) => view.title);
    const more = total - titles.length;
    const body = titles.join(" · ") + (more > 0 ? ` et ${more} autre${more > 1 ? "s" : ""}` : "");

    if (!options.dryRun) {
      try {
        await sendPushToUsers(
          [device.userId],
          {
            title: `Pendant vos heures calmes : ${total} notification${total > 1 ? "s" : ""}`,
            body,
            url: "/interface",
            tag: `QUIET:${device.id}`,
            level: "TODO",
            family: "clients",
          },
          { force: true, deviceIds: [device.id] },
        );
      } catch (error) {
        console.error("[heures calmes] rattrapage non envoyé", error);
        continue;
      }
    }
    result.sent.push({ deviceId: device.id, total });
  }
  return result;
}
