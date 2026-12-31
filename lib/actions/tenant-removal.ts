"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { NotificationType, Prisma, ProfilType, Role, TenantRemovalStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getClientFromUser, requireAuth, requireRole } from "@/lib/auth-helpers";
import { getActorName, getClientDisplayName } from "@/lib/actions/bail-audit-log";
import { getStageKey } from "@/lib/utils/bail-stage";
import { notifyTeam, resolveTeamNotificationsSafely } from "@/lib/notifications/notify";
import { triggerNotificationEmail } from "@/lib/inngest/helpers";

type Result = { success: true } | { success: false; error: string };

const revalidateBail = (bailId: string) => {
  revalidatePath(`/client/proprietaire/baux/${bailId}`);
  revalidatePath(`/interface/baux/${bailId}`);
};

/** Bail dont l'utilisateur connecté est le propriétaire, sinon null. */
async function ownedBail(bailId: string) {
  const user = await requireAuth();
  if (user.role !== Role.UTILISATEUR) return null;
  const client = await getClientFromUser(user.id);
  if (!client) return null;
  const bail = await prisma.bail.findUnique({
    where: { id: bailId },
    select: {
      id: true,
      status: true,
      property: { select: { ownerId: true } },
      parties: {
        select: {
          id: true,
          profilType: true,
          persons: { orderBy: { isPrimary: "desc" }, take: 1, select: { firstName: true, lastName: true, email: true } },
          entreprise: { select: { legalName: true, name: true, email: true } },
        },
      },
    },
  });
  if (!bail || bail.property?.ownerId !== client.id) return null;
  return { bail, client, user };
}

const requestSchema = z.object({
  bailId: z.string().min(1),
  reason: z.string().trim().max(1000, "Message trop long").optional(),
});

/** Le propriétaire demande à l'équipe de retirer son locataire (désistement, changement). Possible jusqu'à la signature. */
export async function requestTenantRemoval(data: unknown): Promise<Result> {
  const parsed = requestSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message || "Données invalides" };
  const { bailId, reason } = parsed.data;
  const owned = await ownedBail(bailId);
  if (!owned) return { success: false, error: "Dossier introuvable" };
  const { bail, client, user } = owned;
  const stage = getStageKey(bail.status);
  if (stage === "signe" || stage === "clos") return { success: false, error: "Le bail est signé ou clos : le locataire ne peut plus être retiré" };
  const tenant = bail.parties.find((p) => p.profilType === ProfilType.LOCATAIRE);
  if (!tenant) return { success: false, error: "Ce dossier n'a pas de locataire" };
  const tenantName = getClientDisplayName(tenant as any) || "Le locataire";

  try {
    await prisma.tenantRemovalRequest.create({
      data: { bailId, tenantId: tenant.id, tenantName, reason: reason || null, createdById: user.id },
    });
  } catch (error) {
    // Une seule demande en attente par dossier (index unique en base) : double clic, deux onglets.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { success: false, error: "Votre demande est déjà envoyée, notre équipe la traite" };
    }
    throw error;
  }
  await notifyTeam({
    type: NotificationType.TENANT_REMOVAL_REQUESTED,
    targetType: "BAIL",
    targetId: bailId,
    metadata: { bailId, clientId: client.id, role: "OWNER", tenantName, reason: reason || null },
  });
  revalidateBail(bailId);
  return { success: true };
}

/** Le propriétaire change d'avis avant la réponse de l'équipe. */
export async function cancelTenantRemoval(data: unknown): Promise<Result> {
  const parsed = z.object({ bailId: z.string().min(1) }).safeParse(data);
  if (!parsed.success) return { success: false, error: "Données invalides" };
  const { bailId } = parsed.data;
  if (!(await ownedBail(bailId))) return { success: false, error: "Dossier introuvable" };
  const cancelled = await prisma.tenantRemovalRequest.updateMany({
    where: { bailId, status: TenantRemovalStatus.PENDING },
    data: { status: TenantRemovalStatus.CANCELLED, decidedAt: new Date() },
  });
  if (cancelled.count === 0) return { success: false, error: "Notre équipe a déjà répondu à cette demande" };
  await resolveTeamNotificationsSafely({ bailId, types: [NotificationType.TENANT_REMOVAL_REQUESTED] });
  revalidateBail(bailId);
  return { success: true };
}

const declineSchema = z.object({
  bailId: z.string().min(1),
  answer: z.string().trim().min(3, "Expliquez au propriétaire pourquoi").max(1000, "Message trop long"),
});

/** L'équipe garde le locataire et l'explique au propriétaire (son espace et un e-mail). Accepter = retirer le locataire. */
export async function declineTenantRemoval(data: unknown): Promise<Result> {
  const user = await requireRole([Role.ADMINISTRATEUR]);
  const parsed = declineSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message || "Données invalides" };
  const { bailId, answer } = parsed.data;
  const request = await prisma.tenantRemovalRequest.findFirst({ where: { bailId, status: TenantRemovalStatus.PENDING } });
  const declined = await prisma.tenantRemovalRequest.updateMany({
    where: { bailId, status: TenantRemovalStatus.PENDING },
    data: { status: TenantRemovalStatus.DECLINED, answer, decidedAt: new Date(), decidedByName: getActorName(user) },
  });
  if (!request || declined.count === 0) return { success: false, error: "Cette demande n'est plus en attente" };
  await resolveTeamNotificationsSafely({ bailId, types: [NotificationType.TENANT_REMOVAL_REQUESTED] });

  const asker = request.createdById ? await prisma.user.findUnique({ where: { id: request.createdById }, select: { email: true, name: true } }) : null;
  if (asker?.email) {
    const baseUrl = (process.env.NEXT_PUBLIC_URL || "http://localhost:3000").replace(/\/$/, "");
    await triggerNotificationEmail({
      to: asker.email,
      userName: asker.name,
      notificationMessage: `${request.tenantName} reste votre locataire pour l'instant. Réponse de notre équipe : ${answer}`,
      interfaceUrl: `${baseUrl}/client/proprietaire/baux/${bailId}`,
    }).catch((error) => console.error("[declineTenantRemoval] e-mail", error));
  }
  revalidateBail(bailId);
  return { success: true };
}
