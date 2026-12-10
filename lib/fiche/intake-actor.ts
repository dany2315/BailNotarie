// Auteur des modifications faites depuis un lien de formulaire (sans connexion) : le propriétaire ou le locataire
// à qui le lien a été envoyé, nommé dans l'historique du dossier.

import { DataChangeSource } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getClientDisplayName } from "@/lib/actions/bail-audit-log";
import { withDataChanges, type DataChangeContext } from "@/lib/fiche/journal";

const ROLES: Record<string, string> = { OWNER: "propriétaire", TENANT: "locataire" };

export async function intakeChangeContext(token: unknown): Promise<DataChangeContext> {
  const fallback: DataChangeContext = { source: DataChangeSource.CLIENT_FORM, actorName: "Le client" };
  if (typeof token !== "string" || !token) return fallback;
  const link = await prisma.intakeLink
    .findUnique({
      where: { token },
      select: {
        target: true,
        client: {
          select: {
            type: true,
            persons: { orderBy: { isPrimary: "desc" }, take: 1, select: { firstName: true, lastName: true, email: true } },
            entreprise: { select: { legalName: true, name: true, email: true } },
          },
        },
      },
    })
    .catch(() => null);
  if (!link) return fallback;
  const role = ROLES[link.target];
  const name = getClientDisplayName(link.client);
  return {
    source: DataChangeSource.CLIENT_FORM,
    actorName: name ? `${name}${role ? ` (${role})` : ""}` : role ? `Le ${role}` : "Le client",
  };
}

/** Exécute `fn` en attribuant ses modifications au client du lien de formulaire. */
export async function withIntakeChanges<T>(token: unknown, fn: () => Promise<T>): Promise<T> {
  return withDataChanges(await intakeChangeContext(token), fn);
}
