// Journal des modifications de la fiche client : qui a changé quoi, quand, et d'où vient la valeur.
// Écrit automatiquement par le client Prisma (lib/prisma.ts) à chaque mise à jour d'une personne, d'une société
// ou d'un foyer ; ce module donne le contexte (source, auteur, pièce lue) et la mise en forme des valeurs.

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

/** Exécute `fn` en attribuant les modifications de fiche qu'elle fait à cette source et à cet auteur. */
export function withDataChanges<T>(context: DataChangeContext, fn: () => Promise<T>): Promise<T> {
  return storage.run(context, fn);
}

export function currentDataChangeContext(): DataChangeContext | undefined {
  return storage.getStore();
}

/** Champs suivis, par modèle : les données de la fiche (pas les identifiants, dates techniques ou statuts). */
export const TRACKED_FIELDS = {
  person: [
    "civility",
    "firstName",
    "lastName",
    "birthName",
    "birthDate",
    "birthPlace",
    "birthCountry",
    "nationality",
    "profession",
    "fullAddress",
    "phone",
    "email",
    "familyStatus",
    "matrimonialRegime",
    "fiscalResident",
  ],
  entreprise: [
    "legalName",
    "name",
    "registration",
    "siren",
    "siret",
    "legalFormLabel",
    "capital",
    "rcsCity",
    "fullAddress",
    "phone",
    "email",
    "representativeName",
    "representativeRole",
    "isRegistered",
  ],
  client: [
    "unionPlace",
    "unionDate",
    "pacsRegime",
    "marriageContractDate",
    "marriageContractNotary",
    "regimeModified",
    "partnerName",
    "divorceCourt",
    "divorceDate",
  ],
} as const;

export type TrackedModel = keyof typeof TRACKED_FIELDS;

/** Valeur enregistrée dans le journal : texte, date au jour près quand elle est à minuit. */
export function journalValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const iso = value.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso;
  }
  if (typeof value === "string") return value.trim() === "" ? null : value;
  return String(value);
}
