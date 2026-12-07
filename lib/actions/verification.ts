"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DataChangeAction, DataChangeSource, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth-helpers";
import { NOTAIRE_KEY_PREFIX, REVOKED_KEY_PREFIX } from "@/lib/utils/verification";
import { getStageKey } from "@/lib/utils/bail-stage";

const schema = z.object({
  bailId: z.string().min(1).max(100),
  pointKeys: z.array(z.string().min(1).max(400)).min(1).max(200),
  verified: z.boolean(),
  /** Ce que l'on valide, en clair (« Pièce d'identité - Jean Dupont »), pour l'historique du dossier. */
  label: z.string().trim().max(300).optional(),
});

/**
 * Valide (ou retire la validation de) un ou plusieurs points de la fiche de
 * vérification d'un dossier. Ne touche ni aux statuts de complétion ni au
 * statut du bail : ceux-ci ne changent qu'à l'envoi au notaire.
 *
 * Dossier envoyé au notaire : tous ses points comptent comme vérifiés. Retirer une validation pose
 * alors une marque « retire: » sur le point ; la remettre efface cette marque.
 */
export async function setVerificationPoints(
  data: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  const user = await requireRole([Role.ADMINISTRATEUR, Role.NOTAIRE]);
  const parsed = schema.safeParse(data);
  if (!parsed.success) return { success: false, error: "Données invalides" };
  const { bailId, pointKeys, verified, label } = parsed.data;

  // Notaire : seulement ses propres validations (clés « notaire: »), sur un dossier qui lui est confié.
  if (user.role === Role.NOTAIRE) {
    if (!pointKeys.every((key) => key.startsWith(NOTAIRE_KEY_PREFIX))) return { success: false, error: "Non autorisé" };
    const assignment = await prisma.dossierNotaireAssignment.findFirst({ where: { bailId, notaireId: user.id }, select: { id: true } });
    if (!assignment) return { success: false, error: "Dossier introuvable" };
  }

  const bail = await prisma.bail.findUnique({ where: { id: bailId }, select: { id: true, status: true } });
  if (!bail) return { success: false, error: "Dossier introuvable" };

  const stage = getStageKey(bail.status);
  if (user.role !== Role.NOTAIRE && (stage === "signe" || stage === "clos")) {
    return { success: false, error: "Dossier signé ou clos : les validations ne changent plus" };
  }
  const sent = user.role !== Role.NOTAIRE && stage === "notaire";
  const revoked = pointKeys.map((key) => `${REVOKED_KEY_PREFIX}${key}`);

  // Points dont l'état change vraiment (pour l'historique) : avant l'envoi, la ligne du point ; après, la marque de retrait.
  const existing = new Set(
    (await prisma.bailVerificationCheck.findMany({ where: { bailId, pointKey: { in: [...pointKeys, ...revoked] } }, select: { pointKey: true } })).map(
      (check) => check.pointKey,
    ),
  );
  const changed = pointKeys.filter((key) =>
    sent ? existing.has(`${REVOKED_KEY_PREFIX}${key}`) === verified : existing.has(key) !== verified,
  );

  if (sent) {
    await prisma.$transaction(
      verified
        ? [
            prisma.bailVerificationCheck.deleteMany({ where: { bailId, pointKey: { in: revoked } } }),
            prisma.bailVerificationCheck.createMany({
              data: pointKeys.map((pointKey) => ({ bailId, pointKey, verifiedById: user.id })),
              skipDuplicates: true,
            }),
          ]
        : [
            prisma.bailVerificationCheck.deleteMany({ where: { bailId, pointKey: { in: pointKeys } } }),
            prisma.bailVerificationCheck.createMany({
              data: revoked.map((pointKey) => ({ bailId, pointKey, verifiedById: user.id })),
              skipDuplicates: true,
            }),
          ],
    );
  } else if (verified) {
    await prisma.bailVerificationCheck.createMany({
      data: pointKeys.map((pointKey) => ({ bailId, pointKey, verifiedById: user.id })),
      skipDuplicates: true,
    });
  } else {
    await prisma.bailVerificationCheck.deleteMany({ where: { bailId, pointKey: { in: pointKeys } } });
  }

  if (changed.length > 0) {
    // Historique du dossier (équipe seulement) : une ligne par point validé ou dont la validation est retirée.
    await prisma.dataChange
      .createMany({
        data: changed.map((pointKey) => ({
          action: verified ? DataChangeAction.CREATE : DataChangeAction.DELETE,
          entity: "check",
          newValue: pointKey,
          label: label ?? null,
          bailId,
          source: user.role === Role.NOTAIRE ? DataChangeSource.NOTAIRE : DataChangeSource.TEAM,
          actorId: user.id,
          actorName: user.name || user.email,
        })),
      })
      .catch((error) => console.error("[journal] validation non journalisée", error));
  }

  revalidatePath(`/interface/baux/${bailId}`);
  revalidatePath("/notaire/dossiers");
  return { success: true };
}
