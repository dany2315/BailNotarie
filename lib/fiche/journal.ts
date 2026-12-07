// Journal des modifications du dossier : qui a changé quoi, quand, et d'où vient la valeur.
// Écrit automatiquement par le client Prisma (lib/prisma.ts) à chaque écriture sur une fiche client, le bien, le bail,
// ses conditions commerciales, une pièce ou une décision sur les diagnostics ; ce module donne le contexte (source,
// auteur, pièce lue). Les champs suivis et leur affichage sont dans journal-fields.ts.

import { AsyncLocalStorage } from "node:async_hooks";
import type { DataChangeSource } from "@prisma/client";

export interface DataChangeContext {
  source: DataChangeSource;
  actorId?: string | null;
  actorName?: string | null;
  /** Pièce lue par l'IA. */
  documentId?: string | null;
  /** Écritures d'essai, annulées ensuite : rien à journaliser. */
  skip?: boolean;
}

const storage = new AsyncLocalStorage<DataChangeContext>();

/** Exécute `fn` en attribuant les modifications du dossier qu'elle fait à cette source et à cet auteur. */
export function withDataChanges<T>(context: DataChangeContext, fn: () => Promise<T>): Promise<T> {
  return storage.run(context, fn);
}

export function currentDataChangeContext(): DataChangeContext | undefined {
  return storage.getStore();
}
