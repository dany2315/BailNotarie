import type { Prisma } from "@prisma/client";

/**
 * Ce que le client dépose ou répond dans une demande reste de son côté tant qu'il ne l'a pas envoyé
 * (« Envoyer à l'équipe ») : l'équipe et le notaire ne le voient pas, et rien n'est notifié.
 * Une ligne fournie sans `sentAt` est donc encore « attendue » pour eux.
 */
export function isUnsentItem(item: { status: string; sentAt?: Date | string | null }): boolean {
  return item.status === "PROVIDED" && !item.sentAt;
}

/** Lignes encore attendues du point de vue de l'équipe : à fournir, ou fournies mais pas envoyées. */
export const WAITING_ITEMS: Prisma.ComplementRequestItemWhereInput = {
  OR: [{ status: "PENDING" }, { status: "PROVIDED", sentAt: null }],
};

/** Pièces que l'équipe et le notaire peuvent voir : toutes, sauf les dépôts pas encore envoyés d'une demande. */
export const SENT_DOCUMENTS: Prisma.DocumentWhereInput = {
  NOT: { complementItem: { is: { status: "PROVIDED", sentAt: null } } },
};
