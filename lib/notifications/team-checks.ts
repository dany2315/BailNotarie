/**
 * Recherche du matin (9 h en semaine, heure de Paris, juste avant le récap) : ce qui attend sans que personne ne s'en rende compte.
 *
 *  - formulaire jamais ouvert (2 jours après l'envoi) ;
 *  - formulaire commencé mais pas envoyé (1 jour après la dernière ouverture) ;
 *  - demande de complément sans réponse (1 jour) ;
 *  - propriétaire arrivé à l'étape du paiement sans payer (1 jour après) ;
 *  - notaire qui n'a pas contacté les clients (7 jours après l'attribution) ;
 *  - client qui attend une réponse du notaire dans la messagerie (48 heures) ;
 *  - dossier où rien ne se passe (7 jours), s'il n'est pas déjà signalé pour une autre raison.
 *
 * Chaque situation crée une notification « À faire » une seule fois (clé d'événement par objet). Elles vont dans la
 * cloche sans alerte individuelle : le récap de 9 h, qui part juste après, les résume. Quand la situation a disparu (formulaire envoyé,
 * paiement reçu, réponse du notaire…), la notification encore ouverte est close.
 */
import { BailStatus, NotificationType, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { UNPAID_WHERE } from "@/lib/payments/paid";
import { notifyTeam, resolveTeamNotifications } from "@/lib/notifications/notify";
import { getEmailDeliveryStatuses, resolveStaleBounces } from "@/lib/email-status";

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

/** Au-delà, la situation est trop ancienne pour créer une alerte (pas d'avalanche au premier passage). */
const MAX_AGE_DAYS = { intake: 21, complement: 30, payment: 45, notary: 45, chat: 14, stalled: 60 } as const;

const ACTIVE_STATUSES: BailStatus[] = [
  BailStatus.DRAFT,
  BailStatus.AWAITING_TENANT,
  BailStatus.AWAITING_TENANT_FORM,
  BailStatus.PENDING_VALIDATION,
  BailStatus.READY_FOR_NOTARY,
  BailStatus.CLIENT_CONTACTED,
  BailStatus.PROVISION_RECEIVED,
];

/** Ce que le dossier attend, selon son étape (phrase de « Dossier qui n'avance plus »). */
const WAITING_FOR: Partial<Record<BailStatus, string>> = {
  DRAFT: "les informations du propriétaire",
  AWAITING_TENANT: "les coordonnées du locataire",
  AWAITING_TENANT_FORM: "le formulaire du locataire",
  PENDING_VALIDATION: "votre vérification des pièces",
  READY_FOR_NOTARY: "le choix du notaire",
  CLIENT_CONTACTED: "la provision du client chez le notaire",
  PROVISION_RECEIVED: "la signature chez le notaire",
};

type Candidate = {
  type: NotificationType;
  eventKey: string;
  targetType: string;
  targetId: string;
  bailId: string | null;
  /** Assez récente pour créer une notification (sinon on se contente de ne pas la fermer). */
  fresh: boolean;
  metadata: Record<string, unknown>;
};

const daysSince = (date: Date, now: Date) => Math.max(1, Math.floor((now.getTime() - date.getTime()) / DAY));
const primaryEmail = (client: { persons: { email: string | null }[]; entreprise: { email: string } | null } | null) =>
  client?.persons[0]?.email || client?.entreprise?.email || null;

async function intakeCandidates(now: Date): Promise<Candidate[]> {
  const links = await prisma.intakeLink.findMany({
    where: {
      status: "PENDING",
      OR: [{ bailId: null }, { bail: { status: { in: ACTIVE_STATUSES } } }],
    },
    select: {
      id: true,
      target: true,
      bailId: true,
      clientId: true,
      createdAt: true,
      formEmailSentAt: true,
      lastFormEmailSentAt: true,
      firstOpenedAt: true,
      lastOpenedAt: true,
      client: { select: { persons: { orderBy: { isPrimary: "desc" }, take: 1, select: { email: true } }, entreprise: { select: { email: true } } } },
    },
  });
  // Retour de Resend sur l'adresse : « bien reçu, pas ouvert » ou rejeté (déjà signalé à part, au moment du rejet).
  const deliveries = await getEmailDeliveryStatuses(links.filter((l) => !l.firstOpenedAt).map((l) => primaryEmail(l.client)));
  const out: Candidate[] = [];
  for (const link of links) {
    const base = { targetType: "INTAKE", targetId: link.id, bailId: link.bailId };
    const meta = { intakeLinkId: link.id, bailId: link.bailId, clientId: link.clientId, intakeTarget: link.target };
    if (!link.firstOpenedAt) {
      // Jamais envoyé par e-mail : le lien a pu être donné autrement, on ne conclut rien.
      const sentAt = link.lastFormEmailSentAt ?? link.formEmailSentAt;
      if (!sentAt || now.getTime() - sentAt.getTime() < 2 * DAY) continue;
      const email = primaryEmail(link.client);
      const delivery = email ? deliveries.get(email.trim().toLowerCase()) : undefined;
      if (delivery?.status === "BOUNCED") continue;
      out.push({
        ...base,
        type: NotificationType.INTAKE_NOT_OPENED,
        eventKey: `INTAKE_NOT_OPENED:${link.id}`,
        fresh: now.getTime() - sentAt.getTime() < MAX_AGE_DAYS.intake * DAY,
        metadata: { ...meta, days: daysSince(sentAt, now), email, emailStatus: delivery?.status ?? null },
      });
    } else if (link.lastOpenedAt && now.getTime() - link.lastOpenedAt.getTime() >= 1 * DAY) {
      out.push({
        ...base,
        type: NotificationType.INTAKE_STARTED_NOT_SUBMITTED,
        eventKey: `INTAKE_STARTED_NOT_SUBMITTED:${link.id}`,
        fresh: now.getTime() - link.lastOpenedAt.getTime() < MAX_AGE_DAYS.intake * DAY,
        metadata: { ...meta, days: daysSince(link.lastOpenedAt, now) },
      });
    }
  }
  return out;
}

async function complementCandidates(now: Date): Promise<Candidate[]> {
  const requests = await prisma.complementRequest.findMany({
    where: { status: "OPEN", lastSentAt: { lte: new Date(now.getTime() - 1 * DAY) }, bail: { status: { in: ACTIVE_STATUSES } } },
    select: { id: true, bailId: true, clientId: true, target: true, lastSentAt: true, recipientEmail: true },
  });
  return requests.map((r) => ({
    type: NotificationType.COMPLEMENT_NO_ANSWER,
    eventKey: `COMPLEMENT_NO_ANSWER:${r.id}`,
    targetType: "BAIL",
    targetId: r.bailId,
    bailId: r.bailId,
    fresh: now.getTime() - r.lastSentAt.getTime() < MAX_AGE_DAYS.complement * DAY,
    metadata: { requestId: r.id, bailId: r.bailId, clientId: r.clientId, role: r.target, days: daysSince(r.lastSentAt, now), email: r.recipientEmail },
  }));
}

/**
 * Propriétaire arrivé au paiement de son formulaire (ordre de paiement créé à l'affichage de l'étape) sans payer
 * depuis au moins un jour. Un dossier simplement ouvert sans que personne n'arrive au paiement ne compte pas :
 * c'est le formulaire qui attend (« formulaire commencé »), pas l'argent.
 */
async function paymentCandidates(now: Date): Promise<Candidate[]> {
  const bails = await prisma.bail.findMany({
    where: {
      ...UNPAID_WHERE,
      status: { in: ACTIVE_STATUSES },
      intakes: { some: { payments: { some: { createdAt: { lte: new Date(now.getTime() - 1 * DAY) } } } } },
    },
    select: { id: true, intakes: { select: { payments: { select: { status: true, createdAt: true } } } } },
  });
  return bails.flatMap((b) => {
    const payments = b.intakes.flatMap((i) => i.payments);
    // Paiement réussi pas encore rattaché, ou en cours de vérification chez Stripe : rien à relancer.
    if (payments.some((p) => p.status === "SUCCEEDED" || p.status === "PROCESSING" || p.status === "UNKNOWN")) return [];
    const reached = new Date(Math.min(...payments.map((p) => p.createdAt.getTime())));
    return [
      {
        type: NotificationType.PAYMENT_OVERDUE,
        eventKey: `PAYMENT_OVERDUE:${b.id}`,
        targetType: "BAIL",
        targetId: b.id,
        bailId: b.id,
        fresh: now.getTime() - reached.getTime() < MAX_AGE_DAYS.payment * DAY,
        metadata: { bailId: b.id, days: daysSince(reached, now), atPaymentStep: true },
      },
    ];
  });
}

async function notaryCandidates(now: Date): Promise<Candidate[]> {
  const assignments = await prisma.dossierNotaireAssignment.findMany({
    where: { bail: { status: BailStatus.READY_FOR_NOTARY }, assignedAt: { lte: new Date(now.getTime() - 7 * DAY) } },
    select: { id: true, bailId: true, assignedAt: true, notaire: { select: { name: true, email: true } } },
  });
  return assignments
    .filter((a) => a.bailId)
    .map((a) => ({
      type: NotificationType.NOTAIRE_STALLED,
      eventKey: `NOTAIRE_STALLED:${a.id}`,
      targetType: "BAIL",
      targetId: a.bailId!,
      bailId: a.bailId,
      fresh: now.getTime() - a.assignedAt.getTime() < MAX_AGE_DAYS.notary * DAY,
      metadata: { bailId: a.bailId, notaireName: a.notaire.name || a.notaire.email, days: daysSince(a.assignedAt, now) },
    }));
}

async function chatCandidates(now: Date): Promise<Candidate[]> {
  // Derniers messages des dossiers suivis par un notaire : si le dernier vient d'un client depuis 48 h, il attend.
  const messages = await prisma.bailMessage.findMany({
    where: {
      createdAt: { gte: new Date(now.getTime() - MAX_AGE_DAYS.chat * DAY) },
      bail: { status: { in: ACTIVE_STATUSES }, dossierAssignments: { some: {} } },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, bailId: true, createdAt: true, sender: { select: { role: true, name: true, email: true } } },
  });
  const latest = new Map<string, (typeof messages)[number]>();
  for (const m of messages) if (!latest.has(m.bailId)) latest.set(m.bailId, m);

  const waiting = [...latest.values()].filter((m) => m.sender.role === Role.UTILISATEUR && now.getTime() - m.createdAt.getTime() >= 48 * HOUR);
  if (waiting.length === 0) return [];
  const assignments = await prisma.dossierNotaireAssignment.findMany({
    where: { bailId: { in: waiting.map((m) => m.bailId) } },
    orderBy: { assignedAt: "desc" },
    select: { bailId: true, notaire: { select: { name: true, email: true } } },
  });
  return waiting.map((m) => {
    const notary = assignments.find((a) => a.bailId === m.bailId)?.notaire;
    return {
      type: NotificationType.CHAT_UNANSWERED,
      eventKey: `CHAT_UNANSWERED:${m.id}`,
      targetType: "BAIL",
      targetId: m.bailId,
      bailId: m.bailId,
      fresh: true,
      metadata: {
        bailId: m.bailId,
        clientName: m.sender.name || null,
        notaireName: notary?.name || notary?.email || null,
        hours: Math.floor((now.getTime() - m.createdAt.getTime()) / HOUR),
      },
    };
  });
}

async function stalledCandidates(now: Date, alreadyFlagged: Set<string>): Promise<Candidate[]> {
  const bails = await prisma.bail.findMany({
    where: { status: { in: ACTIVE_STATUSES } },
    select: { id: true, status: true, createdAt: true },
  });
  if (bails.length === 0) return [];
  const last = await prisma.bailAuditLog.groupBy({
    by: ["bailId"],
    where: { bailId: { in: bails.map((b) => b.id) } },
    _max: { createdAt: true },
  });
  const lastByBail = new Map(last.map((l) => [l.bailId, l._max.createdAt]));
  const out: Candidate[] = [];
  for (const bail of bails) {
    if (alreadyFlagged.has(bail.id)) continue;
    const lastActivity = lastByBail.get(bail.id) ?? bail.createdAt;
    const idle = now.getTime() - lastActivity.getTime();
    if (idle < 7 * DAY) continue;
    out.push({
      type: NotificationType.DOSSIER_STALLED,
      // La date de la dernière activité fait partie de la clé : un dossier qui repart puis se rebloque est signalé à nouveau.
      eventKey: `DOSSIER_STALLED:${bail.id}:${lastActivity.toISOString().slice(0, 10)}`,
      targetType: "BAIL",
      targetId: bail.id,
      bailId: bail.id,
      fresh: idle < MAX_AGE_DAYS.stalled * DAY,
      metadata: { bailId: bail.id, days: daysSince(lastActivity, now), waitingFor: WAITING_FOR[bail.status] ?? null },
    });
  }
  return out;
}

/** Ce que trouve la recherche du matin : c'est aussi tout le contenu du récap de 9 h (voir DIGEST_CONTENTS). */
export const CHECK_TYPES = [
  NotificationType.INTAKE_NOT_OPENED,
  NotificationType.INTAKE_STARTED_NOT_SUBMITTED,
  NotificationType.COMPLEMENT_NO_ANSWER,
  NotificationType.PAYMENT_OVERDUE,
  NotificationType.NOTAIRE_STALLED,
  NotificationType.CHAT_UNANSWERED,
  NotificationType.DOSSIER_STALLED,
];

export interface TeamChecksResult {
  /** Situations récentes : une notification est créée (une seule fois par objet). */
  found: Record<string, number>;
  /** Situations trop anciennes pour alerter (comptées seulement). */
  tooOld: Record<string, number>;
  created: number;
  closed: number;
}

/** Passe du matin. `dryRun` : compte sans rien créer ni fermer (essai). */
export async function runTeamChecks(options: { now?: Date; dryRun?: boolean } = {}): Promise<TeamChecksResult> {
  const now = options.now ?? new Date();
  const [intakes, complements, payments, notaries, chats] = await Promise.all([
    intakeCandidates(now),
    complementCandidates(now),
    paymentCandidates(now),
    notaryCandidates(now),
    chatCandidates(now),
  ]);
  const precise = [...intakes, ...complements, ...payments, ...notaries, ...chats];
  // Un dossier déjà signalé pour une raison précise n'est pas signalé en plus comme « qui n'avance plus ».
  const flagged = new Set(precise.filter((c) => c.fresh && c.bailId).map((c) => c.bailId as string));
  const stalled = await stalledCandidates(now, flagged);
  const all = [...precise, ...stalled];

  const found: Record<string, number> = {};
  const tooOld: Record<string, number> = {};
  for (const c of all) {
    const bucket = c.fresh ? found : tooOld;
    bucket[c.type] = (bucket[c.type] ?? 0) + 1;
  }

  if (options.dryRun) return { found, tooOld, created: 0, closed: 0 };

  // Adresses rejetées depuis corrigées (ou qui marchent de nouveau) : leur notification sort de l'onglet.
  await resolveStaleBounces().catch((error) => console.error("[team-checks] rejets d'adresse non mis à jour", error));

  // La situation a disparu : la notification encore ouverte est close.
  const stillTrue = new Set(all.map((c) => c.eventKey));
  const open = await prisma.notification.findMany({
    where: { type: { in: CHECK_TYPES }, resolvedAt: null, eventKey: { not: null } },
    select: { eventKey: true },
    distinct: ["eventKey"],
  });
  const gone = open.map((n) => n.eventKey as string).filter((key) => !stillTrue.has(key));
  if (gone.length) await resolveTeamNotifications({ eventKeys: gone });

  let created = 0;
  for (const c of all) {
    if (!c.fresh) continue;
    const result = await notifyTeam({
      type: c.type,
      targetType: c.targetType,
      targetId: c.targetId,
      metadata: c.metadata,
      eventKey: c.eventKey,
      dedupe: "ever",
      // Pas d'alerte une par une : le récap qui part juste après les résume (choix de l'équipe, 06/12/2026).
      push: false,
    });
    if (result.created > 0) created++;
  }
  return { found, tooOld, created, closed: gone.length };
}
