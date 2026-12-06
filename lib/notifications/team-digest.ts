/**
 * Récap du matin (9 h du lundi au vendredi, heure de Paris) : le seul e-mail de l'équipe. Pour chaque administrateur qui l'a gardé,
 * la liste de ce qui attend sans bouger (trouvé par la recherche qui part juste avant), et rien les jours où tout est à jour.
 * Envoie aussi une seule alerte qui le résume sur ses appareils.
 */
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { resendSendEmail } from "@/lib/resend-rate-limited";
import MailTeamDigest, { teamDigestSubject, type TeamDigestItem } from "@/emails/mail-team-digest";
import { absoluteUrl } from "@/emails/_shared/layout";
import { describeNotification } from "@/lib/notifications/catalog";
import { CHECK_TYPES } from "@/lib/notifications/team-checks";
import { DEFAULT_PREFERENCE, sendPushToUsers } from "@/lib/notifications/push";

const MAX_ITEMS = 12;

const parisDay = (date: Date) => date.toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });

export interface TeamDigestResult {
  sent: Array<{ userId: string; total: number }>;
  skipped: Array<{ userId: string; reason: "off" | "already-sent" | "nothing-to-do" | "no-email" }>;
}

export async function runTeamDigest(options: { now?: Date; onlyUserIds?: string[]; force?: boolean; dryRun?: boolean } = {}): Promise<TeamDigestResult> {
  const now = options.now ?? new Date();
  const admins = await prisma.user.findMany({
    where: { role: Role.ADMINISTRATEUR, ...(options.onlyUserIds ? { id: { in: options.onlyUserIds } } : {}) },
    select: { id: true, name: true, email: true, notificationPreference: { select: { morningDigest: true, lastDigestAt: true } } },
  });

  const result: TeamDigestResult = { sent: [], skipped: [] };
  const dateLabel = now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" });

  for (const admin of admins) {
    const pref = admin.notificationPreference;
    if (pref && !pref.morningDigest) {
      result.skipped.push({ userId: admin.id, reason: "off" });
      continue;
    }
    if (!options.force && pref?.lastDigestAt && parisDay(pref.lastDigestAt) === parisDay(now)) {
      result.skipped.push({ userId: admin.id, reason: "already-sent" });
      continue;
    }
    if (!admin.email) {
      result.skipped.push({ userId: admin.id, reason: "no-email" });
      continue;
    }

    const rows = await prisma.notification.findMany({
      where: {
        recipientId: admin.id,
        resolvedAt: null,
        // Seulement ce qui attend sans bouger : ce qui arrive dans la journée a déjà été signalé sur le moment.
        type: { in: CHECK_TYPES },
      },
      orderBy: { createdAt: "desc" },
      select: { type: true, targetType: true, targetId: true, metadata: true, level: true, claimedByName: true, claimedById: true },
    });
    if (rows.length === 0) {
      result.skipped.push({ userId: admin.id, reason: "nothing-to-do" });
      continue;
    }

    const items: TeamDigestItem[] = rows
      .map((row) => {
        const view = describeNotification({ type: row.type, targetType: row.targetType, targetId: row.targetId, metadata: row.metadata });
        return {
          title: view.title,
          body: view.body || undefined,
          urgent: (row.level ?? view.level) === "URGENT",
          href: view.href && !/^(tel|mailto):/.test(view.href) ? absoluteUrl(view.href) : absoluteUrl("/interface"),
          actionLabel: view.href && /^(tel|mailto):/.test(view.href) ? "Ouvrir BailNotarie" : view.actionLabel,
          claimedBy: row.claimedById && row.claimedById !== admin.id ? row.claimedByName : null,
        };
      })
      .sort((a, b) => Number(b.urgent) - Number(a.urgent));
    const urgent = items.filter((i) => i.urgent).length;

    if (options.dryRun) {
      result.sent.push({ userId: admin.id, total: rows.length });
      continue;
    }

    const firstName = (admin.name || "").trim().split(/\s+/)[0] || null;
    const email = await resendSendEmail({
      from: "BailNotarie – Équipe <contact@bailnotarie.fr>",
      to: admin.email,
      subject: teamDigestSubject(rows.length, urgent),
      react: MailTeamDigest({
        firstName,
        dateLabel,
        total: rows.length,
        urgent,
        items: items.slice(0, MAX_ITEMS),
        interfaceUrl: absoluteUrl("/interface"),
        settingsUrl: absoluteUrl("/interface/notifications"),
      }),
    });
    if (email.error) {
      console.error(`[récap] e-mail non envoyé à ${admin.id}`, email.error);
      continue;
    }

    await prisma.notificationPreference.upsert({
      where: { userId: admin.id },
      // Sans ligne de réglages : les heures calmes partent du défaut de l'application (non), pas de celui de la base (oui).
      create: { userId: admin.id, lastDigestAt: now, quietHours: DEFAULT_PREFERENCE.quietHours },
      update: { lastDigestAt: now },
    });

    try {
      await sendPushToUsers(
        [admin.id],
        {
          title: teamDigestSubject(rows.length, urgent),
          body: items[0] ? `D'abord : ${items[0].title}` : "Tout est dans la cloche.",
          url: "/interface",
          tag: `DIGEST:${parisDay(now)}`,
          level: urgent > 0 ? "URGENT" : "TODO",
          family: "clients",
        },
        { force: true },
      );
    } catch (error) {
      console.error("[récap] alerte du matin non envoyée", error);
    }

    result.sent.push({ userId: admin.id, total: rows.length });
  }
  return result;
}
