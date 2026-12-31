// Module serveur (appelé par la tâche de fond, quelques minutes après l'assignation).
import { BailFamille, BailMessageType, BailStatus, NotificationType, ProfilType, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pusherServer } from "@/lib/pusher";
import { notifyChatRecipients } from "@/lib/bail-chat-notify";
import { notifyTeam } from "@/lib/notifications/notify";
import { computeNotaryProvision } from "@/lib/utils/notary-cost";
import { provisionMessageText } from "@/lib/notaire/provision-text";

/** Le dossier est chez le notaire et la provision n'est pas encore versée. */
const WAITING_PROVISION: BailStatus[] = [BailStatus.READY_FOR_NOTARY, BailStatus.CLIENT_CONTACTED];

/**
 * Écrit au propriétaire (et au locataire si les frais sont partagés) au nom du notaire assigné : prix, provision, RIB.
 * Bail d'habitation seulement. Une seule fois par personne et par notaire : relancer la tâche n'envoie rien de plus.
 */
export async function sendProvisionMessages(bailId: string, notaireId: string): Promise<{ sent: string[]; reason?: string }> {
  const assignment = await prisma.dossierNotaireAssignment.findFirst({
    where: { bailId, notaireId },
    include: {
      notaire: { select: { id: true, name: true, email: true, role: true } },
      bail: {
        include: {
          property: { select: { fullAddress: true } },
          parties: { select: { id: true, profilType: true } },
          auditLogs: { where: { toStatus: BailStatus.PROVISION_RECEIVED }, take: 1, select: { id: true } },
        },
      },
    },
  });
  const bail = assignment?.bail;
  if (!assignment || !bail) return { sent: [], reason: "Dossier confié à un autre notaire" };
  if (assignment.notaire.role !== Role.NOTAIRE) return { sent: [], reason: "Compte notaire invalide" };
  if (bail.bailFamily === BailFamille.COMMERCIAL) return { sent: [], reason: "Bail commercial" };
  if (!WAITING_PROVISION.includes(bail.status)) return { sent: [], reason: "Le dossier n'attend pas la provision" };
  if (bail.auditLogs.length > 0) return { sent: [], reason: "Provision déjà versée" };
  if (!(bail.rentAmount > 0)) return { sent: [], reason: "Loyer inconnu" };

  const owners = bail.parties.filter((p) => p.profilType === ProfilType.PROPRIETAIRE);
  const tenants = bail.parties.filter((p) => p.profilType === ProfilType.LOCATAIRE);
  const shared = bail.notaryFeesShared === true;
  const recipients = [
    ...owners.map((p) => ({ id: p.id, role: "OWNER" as const })),
    ...(shared ? tenants.map((p) => ({ id: p.id, role: "TENANT" as const })) : []),
  ];
  const already = await prisma.bailMessage.findMany({
    where: { bailId, senderId: notaireId, automatic: true, recipientPartyId: { in: recipients.map((r) => r.id) } },
    select: { recipientPartyId: true },
  });
  const done = new Set(already.map((m) => m.recipientPartyId));

  const sent: string[] = [];
  const roles: string[] = [];
  for (const recipient of recipients) {
    if (done.has(recipient.id)) continue;
    const content = provisionMessageText({ rentAmount: bail.rentAmount, shared, role: recipient.role, address: bail.property?.fullAddress });
    const message = await prisma.bailMessage.create({
      data: { bailId, senderId: notaireId, messageType: BailMessageType.MESSAGE, content, recipientPartyId: recipient.id, automatic: true },
      include: {
        sender: { select: { id: true, name: true, email: true, role: true, clientId: true } },
        recipientParty: { select: { id: true } },
      },
    });
    sent.push(message.id);
    roles.push(recipient.role);
    try {
      await pusherServer.trigger(`presence-bail-${bailId}`, "new-message", { message: { ...message, createdAt: message.createdAt.toISOString() } });
    } catch (error) {
      console.error("[provision] envoi en direct impossible", error);
    }
    await notifyChatRecipients(bailId, assignment.notaire, content, recipient.id);
  }
  if (sent.length === 0) return { sent, reason: "Déjà envoyé" };

  await prisma.dossierNotaireAssignment.update({ where: { id: assignment.id }, data: { provisionMessageSentAt: new Date() } });
  await notifyTeam({
    type: NotificationType.PROVISION_MESSAGE_SENT,
    targetType: "BAIL",
    targetId: bailId,
    metadata: {
      bailId,
      notaireName: assignment.notaire.name,
      provision: computeNotaryProvision(bail.rentAmount).total,
      shared,
      recipients: roles,
    },
  });
  return { sent };
}
