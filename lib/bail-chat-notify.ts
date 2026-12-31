// Module serveur : e-mail aux personnes hors ligne quand un message arrive dans la discussion d'un bail.
import { ProfilType, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isUserOnlineInChannel } from "@/lib/pusher";
import { triggerChatMessageNotificationEmail } from "@/lib/inngest/helpers";

/**
 * Notifie les destinataires hors ligne d'un nouveau message via Inngest
 */
export async function notifyChatRecipients(
  bailId: string,
  sender: { id: string; name: string | null; email: string; role: Role },
  messageContent: string,
  recipientPartyId: string | null,
  /** Noms des fichiers joints au message. */
  fileNames: string[] = []
) {
  try {
    const presenceChannel = `presence-bail-${bailId}`;
    
    // Récupérer les informations du bail pour l'adresse
    const bail = await prisma.bail.findUnique({
      where: { id: bailId },
      include: {
        property: {
          select: {
            fullAddress: true,
          },
        },
      },
    });

    const bailAddress = bail?.property?.fullAddress || null;

    // Trouver les destinataires potentiels selon le rôle de l'expéditeur
    let recipientUsers: { id: string; email: string; name: string | null }[] = [];
    // Dossier du notaire : le lien de l'e-mail l'ouvre directement.
    let notaireDossierId: string | null = null;
    // Le client accède au chat depuis son propre espace.
    let clientSpace: "proprietaire" | "locataire" = "proprietaire";

    if (sender.role === Role.UTILISATEUR) {
      // Si l'expéditeur est un client, notifier le notaire assigné
      const assignment = await prisma.dossierNotaireAssignment.findFirst({
        where: { bailId },
        include: {
          notaire: {
            select: {
              id: true,
              email: true,
              name: true,
            },
          },
        },
      });
      
      if (assignment?.notaire) {
        recipientUsers = [assignment.notaire];
        notaireDossierId = assignment.id;
      }
    } else if (sender.role === Role.NOTAIRE && recipientPartyId) {
      // Si l'expéditeur est un notaire, notifier uniquement les utilisateurs de la partie destinataire
      const party = await prisma.client.findUnique({
        where: { id: recipientPartyId },
        include: {
          users: {
            select: {
              id: true,
              email: true,
              name: true,
            },
          },
        },
      });

      if (party?.profilType === ProfilType.LOCATAIRE) clientSpace = "locataire";
      if (party?.users) {
        recipientUsers = party.users.filter((u: { id: string }) => u.id !== sender.id);
      }
    }

    // Vérifier quels destinataires sont hors ligne et leur envoyer une notification
    for (const recipient of recipientUsers) {
      const isOnline = await isUserOnlineInChannel(presenceChannel, recipient.id);
      
      if (!isOnline && recipient.email) {
        // Déterminer l'URL du chat selon le type de destinataire
        const baseUrl = process.env.NEXT_PUBLIC_URL || "https://www.bailnotarie.fr";
        const chatUrl = sender.role === Role.UTILISATEUR
          ? `${baseUrl}/notaire/dossiers${notaireDossierId ? `/${notaireDossierId}` : ""}` // Le notaire : le dossier concerné
          : `${baseUrl}/client/${clientSpace}/baux/${bailId}?chat=1`; // Le client accède au chat depuis son bail

        // Envoyer la notification via Inngest (throttled pour éviter le spam)
        await triggerChatMessageNotificationEmail({
          recipientEmail: recipient.email,
          recipientName: recipient.name,
          senderName: sender.name || sender.email,
          senderRole: sender.role === Role.NOTAIRE ? "notaire" : "client",
          messagePreview: messageContent,
          fileNames,
          bailAddress,
          chatUrl,
        });
      }
    }
  } catch (error) {
    // Ne pas faire échouer l'envoi du message si la notification échoue
    console.error("Erreur lors de la notification des destinataires:", error);
  }
}
