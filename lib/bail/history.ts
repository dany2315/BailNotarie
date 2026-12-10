import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth-helpers";
import { Role } from "@prisma/client";
import { getClientDisplayName } from "@/lib/actions/bail-audit-log";
import { STATUS_LABELS, type BailStatusValue } from "@/lib/utils/bail-stage";
import { buildJournalEvents } from "@/lib/bail/journal-history";

/**
 * Historique d'un dossier, pour l'équipe : tout ce qui s'est passé, du plus récent au plus ancien, rassemblé
 * depuis ce qui est déjà enregistré (journal du bail, relances, demandes, notaire prévenu, journal des
 * modifications des données et des pièces). Rien n'est écrit ici : les dossiers existants ont donc aussi leurs
 * relances et leurs demandes dans l'historique ; le journal des modifications commence à sa mise en place.
 */

export type HistoryCategory = "etapes" | "modifications" | "pieces" | "demandes" | "relances";
export type HistoryTone = "primary" | "green" | "amber" | "sky" | "violet" | "slate" | "red";
export type HistoryIcon =
  | "created"
  | "payment"
  | "tenant"
  | "form"
  | "status"
  | "back"
  | "notaire"
  | "notify"
  | "signed"
  | "stopped"
  | "request"
  | "answer"
  | "accepted"
  | "cancelled"
  | "email"
  | "call"
  | "snooze"
  | "edit"
  | "ai"
  | "document"
  | "documentRemoved"
  | "check"
  | "uncheck"
  | "decision";

export interface HistoryEvent {
  id: string;
  at: string;
  category: HistoryCategory;
  icon: HistoryIcon;
  tone: HistoryTone;
  title: string;
  /** Qui l'a fait (personne, client, notaire), ou rien pour un passage automatique. */
  actor?: string | null;
  /** Changement de statut : l'ancien et le nouveau, en pastilles. */
  statusChange?: { from: string | null; to: string };
  /** Une phrase de détail (motif, note, mot ajouté). */
  detail?: string | null;
  /** Ce qui était demandé ou relancé (pièces, informations). */
  items?: string[];
  /** Journal : chaque donnée modifiée, avec l'ancienne et la nouvelle valeur. */
  changes?: Array<{ label: string; from: string | null; to: string | null }>;
  /** Journal : d'où vient la modification (Client, Équipe, Notaire, IA…). */
  source?: string;
}

const ORDER: BailStatusValue[] = ["DRAFT", "AWAITING_TENANT", "AWAITING_TENANT_FORM", "PENDING_VALIDATION", "READY_FOR_NOTARY", "CLIENT_CONTACTED", "PROVISION_RECEIVED", "SIGNED"];

const STATUS_TITLES: Record<string, string> = {
  DRAFT: "Dossier revenu en brouillon",
  AWAITING_TENANT: "En attente du locataire",
  AWAITING_TENANT_FORM: "En attente du formulaire du locataire",
  PENDING_VALIDATION: "Dossier à vérifier par l'équipe",
  READY_FOR_NOTARY: "Dossier prêt pour le notaire",
  CLIENT_CONTACTED: "Le notaire a contacté les clients",
  PROVISION_RECEIVED: "Provision reçue par le notaire",
  SIGNED: "Bail signé",
  TERMINATED: "Bail terminé",
  DESISTE: "Le client s'est désisté",
  CLASSE_SANS_SUITE: "Dossier classé sans suite",
};

const REMINDER_REASONS: Record<string, string> = {
  OWNER_FORM: "Formulaire du propriétaire à terminer",
  TENANT_TO_ADD: "Locataire à indiquer",
  TENANT_FORM: "Formulaire du locataire à remplir",
  TENANT_VIA_OWNER: "Faire remplir le formulaire au locataire",
  MISSING_ITEMS: "Pièces et informations demandées",
  RENT_CAP: "Loyer au-dessus du plafond",
  DIAGNOSTICS: "Diagnostics",
};

const ROLE = { OWNER: "propriétaire", TENANT: "locataire" } as const;

const statusLabel = (status: string | null | undefined) => (status ? STATUS_LABELS[status as BailStatusValue] ?? status : null);

/** « au propriétaire (Vitalie Chailan) », ou « le propriétaire (…) » ; sans nom connu, sans parenthèses. */
function toWhom(target: "OWNER" | "TENANT", name?: string | null, article: "au" | "le" = "au") {
  return `${article} ${ROLE[target]}${name ? ` (${name})` : ""}`;
}

function statusEvent(log: { id: string; createdAt: Date; actorName: string; fromStatus: string | null; toStatus: string | null; tenantName: string | null }): HistoryEvent {
  const to = log.toStatus ?? "";
  // Retrait du locataire : le changement de statut porte son nom.
  if (log.tenantName) {
    return {
      id: log.id,
      at: log.createdAt.toISOString(),
      category: "etapes",
      icon: "tenant",
      tone: "red",
      title: `Locataire retiré : ${log.tenantName}`,
      actor: log.actorName,
      statusChange: { from: statusLabel(log.fromStatus), to: statusLabel(to) ?? to },
    };
  }
  const back = ORDER.includes(to as BailStatusValue) && ORDER.indexOf(to as BailStatusValue) < ORDER.indexOf((log.fromStatus ?? "") as BailStatusValue);
  const stopped = to === "DESISTE" || to === "CLASSE_SANS_SUITE" || to === "TERMINATED";
  return {
    id: log.id,
    at: log.createdAt.toISOString(),
    category: "etapes",
    icon: back ? "back" : to === "SIGNED" ? "signed" : stopped ? "stopped" : "status",
    tone: back ? "amber" : to === "SIGNED" ? "green" : stopped ? "slate" : "primary",
    title: back ? `Retour à « ${statusLabel(to)} »` : STATUS_TITLES[to] ?? "Statut du dossier modifié",
    actor: log.actorName === "BailNotarie" ? null : log.actorName,
    statusChange: { from: statusLabel(log.fromStatus), to: statusLabel(to) ?? to },
  };
}

export async function loadBailHistory(bailId: string): Promise<HistoryEvent[]> {
  await requireRole([Role.ADMINISTRATEUR, Role.OPERATEUR, Role.REVIEWER]);
  return buildBailHistory(prisma, bailId);
}

/**
 * Journal du dossier pour son notaire, en lecture seule : les modifications des données et les pièces (dépôts,
 * retraits, validations). Les étapes internes, relances et demandes de l'équipe n'y sont pas.
 */
export async function loadNotaireJournal(bailId: string): Promise<HistoryEvent[]> {
  const user = await requireRole([Role.NOTAIRE]);
  const assignment = await prisma.dossierNotaireAssignment.findFirst({ where: { bailId, notaireId: user.id }, select: { id: true } });
  if (!assignment) return [];
  const events = await buildJournalEvents(prisma, bailId);
  return events.sort((a, b) => +new Date(b.at) - +new Date(a.at));
}

/** Le calcul seul, sans contrôle d'accès : `loadBailHistory` vérifie le rôle avant de l'appeler. */
export async function buildBailHistory(db: typeof prisma, bailId: string): Promise<HistoryEvent[]> {
  const [logs, reminders, requests, notaireRequests, notices, statusNotifications] = await Promise.all([
    db.bailAuditLog.findMany({ where: { bailId }, orderBy: { createdAt: "desc" } }),
    db.bailReminder.findMany({ where: { bailId }, orderBy: { createdAt: "desc" } }),
    db.complementRequest.findMany({
      where: { bailId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        clientId: true,
        target: true,
        status: true,
        origin: true,
        message: true,
        sentCount: true,
        lastSentAt: true,
        submittedAt: true,
        closedAt: true,
        createdAt: true,
        createdByName: true,
        items: { select: { label: true, status: true }, orderBy: { position: "asc" } },
      },
    }),
    db.notaireRequest.findMany({
      where: { dossier: { bailId } },
      select: { id: true, title: true, status: true, createdAt: true, createdBy: { select: { name: true, email: true } } },
    }),
    // « Notifier le notaire » laisse une note interne : c'est la seule trace de cet e-mail.
    db.commentInterface.findMany({
      where: { target: "BAIL", targetId: bailId, body: { startsWith: "Notaire prévenu" } },
      select: { id: true, body: true, createdAt: true, createdBy: { select: { name: true, email: true } } },
    }),
    // Anciens passages automatiques de statut, d'avant leur ajout au journal : leur notification en garde la trace.
    db.notification.findMany({
      where: { type: "BAIL_STATUS_CHANGED", targetType: "BAIL", targetId: bailId },
      distinct: ["createdAt"],
      select: { id: true, metadata: true, createdAt: true },
    }),
  ]);

  const clientIds = [...new Set([...reminders.map((r) => r.clientId), ...requests.map((r) => r.clientId), ...logs.map((l) => l.tenantId)].filter((id): id is string => !!id))];
  const clients = clientIds.length
    ? await db.client.findMany({
        where: { id: { in: clientIds } },
        select: { id: true, type: true, persons: { where: { isPrimary: true }, take: 1, select: { firstName: true, lastName: true, email: true } }, entreprise: { select: { legalName: true, name: true, email: true } } },
      })
    : [];
  const nameOf = (id?: string | null) => (id ? getClientDisplayName(clients.find((c) => c.id === id)) : null);

  const events: HistoryEvent[] = [];

  for (const log of logs) {
    const base = { id: log.id, at: log.createdAt.toISOString(), actor: log.actorName };
    switch (log.eventType) {
      case "BAIL_CREATED":
        events.push({ ...base, category: "etapes", icon: "created", tone: "slate", title: "Dossier créé" });
        break;
      case "PAYMENT_RECEIVED":
        events.push({ ...base, category: "etapes", icon: "payment", tone: "green", title: "Frais de dossier payés" });
        break;
      case "TENANT_ADDED":
        {
          // Nom actuel du locataire : à l'ajout, on n'a souvent que son adresse e-mail.
          const tenant = nameOf(log.tenantId) || log.tenantName;
          events.push({ ...base, category: "etapes", icon: "tenant", tone: "primary", title: tenant ? `Locataire ajouté : ${tenant}` : "Locataire ajouté" });
        }
        break;
      case "TENANT_FORM_SUBMITTED":
        events.push({ ...base, actor: nameOf(log.tenantId) || log.tenantName || log.actorName, category: "etapes", icon: "form", tone: "green", title: "Formulaire du locataire envoyé" });
        break;
      case "NOTAIRE_ASSIGNED":
        events.push({ ...base, category: "etapes", icon: "notaire", tone: "violet", title: `Dossier confié à ${log.notaireName ? `Maître ${log.notaireName}` : "un notaire"}` });
        break;
      case "STATUS_CHANGED":
        events.push(statusEvent(log));
        break;
    }
  }

  // Passages de statut connus seulement par leur notification (d'avant le journal complet), sans doublon avec
  // une ligne du journal du même statut à quelques minutes près.
  const logged = logs.filter((log) => log.eventType === "STATUS_CHANGED");
  for (const notification of statusNotifications) {
    const meta = (notification.metadata ?? {}) as { oldStatus?: string; newStatus?: string; byNotaire?: boolean };
    if (!meta.newStatus) continue;
    const near = logged.some((log) => log.toStatus === meta.newStatus && Math.abs(+log.createdAt - +notification.createdAt) < 5 * 60 * 1000);
    if (near) continue;
    events.push({
      ...statusEvent({ id: notification.id, createdAt: notification.createdAt, actorName: "BailNotarie", fromStatus: meta.oldStatus ?? null, toStatus: meta.newStatus, tenantName: null }),
    });
  }

  for (const notice of notices) {
    // « Notaire prévenu par e-mail (le dossier est complet) : Maître X. Mot ajouté : « … » »
    const kind = notice.body.match(/\(([^)]+)\)/)?.[1];
    const word = notice.body.match(/Mot ajouté : « (.+) »/)?.[1];
    events.push({
      id: notice.id,
      at: notice.createdAt.toISOString(),
      category: "etapes",
      icon: "notify",
      tone: "violet",
      title: "Notaire prévenu par e-mail",
      actor: notice.createdBy?.name || notice.createdBy?.email,
      detail: [kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : null, word ? `« ${word} »` : null].filter(Boolean).join(" · ") || null,
    });
  }

  for (const reminder of reminders) {
    const target = reminder.target as "OWNER" | "TENANT";
    const name = nameOf(reminder.clientId);
    const items = Array.isArray(reminder.items) ? (reminder.items as unknown[]).filter((item): item is string => typeof item === "string") : [];
    const byNotaire = reminder.note === "Relance du notaire";
    const base = { id: reminder.id, at: reminder.createdAt.toISOString(), category: "relances" as const, actor: reminder.createdByName };
    if (reminder.channel === "SNOOZE") {
      const until = reminder.snoozeUntil ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(reminder.snoozeUntil) : null;
      events.push({ ...base, icon: "snooze", tone: "slate", title: `Relances reportées${until ? ` jusqu'au ${until}` : ""}`, detail: reminder.note || REMINDER_REASONS[reminder.reason] });
    } else if (reminder.channel === "CALL") {
      events.push({ ...base, icon: "call", tone: "sky", title: `Appel ${toWhom(target, name)}`, detail: reminder.note || REMINDER_REASONS[reminder.reason] });
    } else {
      events.push({
        ...base,
        icon: "email",
        tone: "sky",
        title: byNotaire ? `Le notaire a relancé ${toWhom(target, name, "le")}` : `Relance envoyée ${toWhom(target, name)}`,
        detail: byNotaire ? null : reminder.note || REMINDER_REASONS[reminder.reason],
        items,
      });
    }
  }

  for (const request of requests) {
    const target = request.target as "OWNER" | "TENANT";
    const name = nameOf(request.clientId);
    const byNotaire = request.origin === "NOTAIRE";
    const labels = request.items.map((item) => item.label);
    events.push({
      id: `${request.id}-sent`,
      at: request.createdAt.toISOString(),
      category: "demandes",
      icon: "request",
      tone: "amber",
      title: `${byNotaire ? "Le notaire a demandé" : "Demande envoyée"} ${toWhom(target, name)}`,
      actor: request.createdByName,
      detail: request.message?.trim() ? `« ${request.message.trim()} »` : null,
      items: labels,
    });
    // Relances de l'équipe : seul le nombre et la dernière date sont gardés (celles du notaire sont des relances à part).
    if (request.sentCount > 1 && !byNotaire) {
      events.push({
        id: `${request.id}-remind`,
        at: request.lastSentAt.toISOString(),
        category: "relances",
        icon: "email",
        tone: "sky",
        title: `Demande relancée ${toWhom(target, name)}`,
        detail: request.sentCount > 2 ? `${request.sentCount - 1} relances au total, la dernière ici` : null,
        items: request.items.filter((item) => item.status === "PENDING").map((item) => item.label),
      });
    }
    if (request.submittedAt) {
      events.push({
        id: `${request.id}-answer`,
        at: request.submittedAt.toISOString(),
        category: "demandes",
        icon: "answer",
        tone: "green",
        title: `${name || `Le ${ROLE[target]}`} a répondu${byNotaire ? " au notaire" : ""}`,
        items: labels,
      });
    }
    if (request.closedAt && (request.status === "ACCEPTED" || request.status === "CANCELLED")) {
      const accepted = request.status === "ACCEPTED";
      events.push({
        id: `${request.id}-closed`,
        at: request.closedAt.toISOString(),
        category: "demandes",
        icon: accepted ? "accepted" : "cancelled",
        tone: accepted ? "green" : "slate",
        title: accepted ? `Réponse du ${ROLE[target]} acceptée` : `Demande ${toWhom(target, name)} annulée`,
      });
    }
  }

  for (const request of notaireRequests) {
    events.push({
      id: request.id,
      at: request.createdAt.toISOString(),
      category: "demandes",
      icon: "request",
      tone: "amber",
      title: "Demande du notaire",
      actor: request.createdBy?.name || request.createdBy?.email,
      detail: request.title,
    });
  }

  // Journal des modifications : données du dossier et pièces.
  events.push(...(await buildJournalEvents(db, bailId)));

  return events.sort((a, b) => +new Date(b.at) - +new Date(a.at));
}
