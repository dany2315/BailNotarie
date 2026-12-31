import { prisma } from "@/lib/prisma";
import { BailAuditEventType, BailStatus, Prisma, type PrismaClient } from "@prisma/client";
import { createBailAuditLog, getActorName } from "@/lib/actions/bail-audit-log";
import { STATUS_LABELS } from "@/lib/utils/bail-stage";
import { scheduleProvisionMessage } from "@/lib/inngest/helpers";
import { syncBailCommissionSafely } from "@/lib/affiliation/commissions";

type Db = PrismaClient | Prisma.TransactionClient;

export type StatusChange =
  /** Le statut a changé : une ligne est écrite dans l'historique. */
  | { outcome: "changed"; from: BailStatus; to: BailStatus }
  /** Le dossier était déjà dans ce statut (double clic, recalcul en double) : rien n'est écrit. */
  | { outcome: "unchanged"; status: BailStatus }
  /** Quelqu'un d'autre a changé le statut entre-temps : rien n'est écrit, rien n'est écrasé. */
  | { outcome: "conflict"; current: BailStatus }
  | { outcome: "missing" };

const BEFORE_NOTARY = new Set<BailStatus>([
  BailStatus.DRAFT,
  BailStatus.AWAITING_TENANT,
  BailStatus.AWAITING_TENANT_FORM,
  BailStatus.PENDING_VALIDATION,
]);

/**
 * Seule façon de changer le statut d'un bail. Le changement n'a lieu que si le dossier est encore dans le statut
 * attendu (`from`, ou celui lu à l'instant) ; l'historique reçoit alors une ligne, et une seule, avec son auteur.
 * - même statut demandé deux fois (double clic, deux recalculs simultanés) : aucune ligne de plus ;
 * - statut changé par un autre entre-temps (page restée ouverte, le notaire a avancé) : rien n'est écrasé, l'appelant
 *   dit à la personne ce qu'il en est (`statusConflictMessage`).
 */
export async function changeBailStatus(
  input: {
    bailId: string;
    to: BailStatus;
    /** Statut que la personne voyait à l'écran. Sans lui, celui lu en base à l'instant. */
    from?: BailStatus | null;
    /** Sans auteur : changement automatique, affiché « BailNotarie ». */
    actor?: { id?: string | null; name?: string | null; email?: string | null } | null;
    /** Autres champs simples écrits avec le statut (ex. updatedById). */
    data?: Omit<Prisma.BailUncheckedUpdateManyInput, "status">;
  },
  db: Db = prisma,
): Promise<StatusChange> {
  let from = input.from ?? null;
  if (!from) {
    const bail = await db.bail.findUnique({ where: { id: input.bailId }, select: { status: true } });
    if (!bail) return { outcome: "missing" };
    from = bail.status;
  }
  if (from === input.to) {
    const bail = await db.bail.findUnique({ where: { id: input.bailId }, select: { status: true } });
    if (!bail) return { outcome: "missing" };
    return bail.status === input.to ? { outcome: "unchanged", status: input.to } : { outcome: "conflict", current: bail.status };
  }

  const moved = await db.bail.updateMany({
    where: { id: input.bailId, status: from },
    data: { ...input.data, status: input.to },
  });
  if (moved.count === 0) {
    const bail = await db.bail.findUnique({ where: { id: input.bailId }, select: { status: true } });
    if (!bail) return { outcome: "missing" };
    return bail.status === input.to ? { outcome: "unchanged", status: input.to } : { outcome: "conflict", current: bail.status };
  }

  await createBailAuditLog(
    {
      bailId: input.bailId,
      eventType: BailAuditEventType.STATUS_CHANGED,
      actorId: input.actor?.id ?? null,
      actorName: input.actor ? getActorName(input.actor) : "BailNotarie",
      fromStatus: from,
      toStatus: input.to,
    },
    db,
  );
  // Commission du professionnel qui a amené le propriétaire : gagnée à la signature, annulée si elle est retirée.
  if (from === BailStatus.SIGNED || input.to === BailStatus.SIGNED) await syncBailCommissionSafely(input.bailId, db);
  // Le dossier (re)part chez le notaire : son message sur le prix et la provision, s'il n'a pas déjà été envoyé.
  if (input.to === BailStatus.READY_FOR_NOTARY && BEFORE_NOTARY.has(from)) {
    const assigned = await db.dossierNotaireAssignment.findFirst({ where: { bailId: input.bailId }, select: { notaireId: true } });
    if (assigned) await scheduleProvisionMessage({ bailId: input.bailId, notaireId: assigned.notaireId });
  }
  return { outcome: "changed", from, to: input.to };
}

/** Ce que voit la personne quand le statut a changé pendant qu'elle avait la page ouverte. */
export function statusConflictMessage(current: BailStatus): string {
  return `Le dossier est déjà passé à « ${STATUS_LABELS[current] ?? current} » entre-temps : rien n'a été modifié. La page affiche maintenant son statut actuel.`;
}
