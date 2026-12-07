// Côté serveur : la comparution lit et écrit la fiche client (personne, foyer, société). Chaque écriture est
// journalisée par le client Prisma (lib/prisma.ts) ; ce module fait le lien entre les champs de la comparution
// et les colonnes de la fiche, et applique ce que l'IA a lu dans les pièces.

import { Civility, DataChangeSource, FamilyStatus, MatrimonialRegime, PacsRegime } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withDataChanges } from "@/lib/fiche/journal";
import { sameText, type CompanyFieldKey, type FieldScope, type HouseholdFieldKey, type PersonFieldKey } from "./model";

/* -------------------------------------------------------------------------- */
/*                              Champs et colonnes                            */
/* -------------------------------------------------------------------------- */

export const PERSON_COLUMNS: Record<PersonFieldKey, string> = {
  civility: "civility",
  firstNames: "firstName",
  lastName: "lastName",
  birthName: "birthName",
  birthDate: "birthDate",
  birthCity: "birthPlace",
  birthCountry: "birthCountry",
  nationality: "nationality",
  profession: "profession",
  address: "fullAddress",
  familyStatus: "familyStatus",
  fiscalResident: "fiscalResident",
};

/** Le régime est à part : celui du mariage est sur la personne principale, celui du PACS sur le foyer. */
export const HOUSEHOLD_COLUMNS: Record<Exclude<HouseholdFieldKey, "regime">, string> = {
  unionPlace: "unionPlace",
  unionDate: "unionDate",
  contractDate: "marriageContractDate",
  contractNotary: "marriageContractNotary",
  regimeModified: "regimeModified",
  partnerName: "partnerName",
  divorceCourt: "divorceCourt",
  divorceDate: "divorceDate",
};

export const COMPANY_COLUMNS: Record<CompanyFieldKey, string> = {
  legalName: "legalName",
  legalForm: "legalFormLabel",
  capital: "capital",
  address: "fullAddress",
  siren: "siren",
  rcsCity: "rcsCity",
  representative: "representativeName",
  representativeRole: "representativeRole",
};

const DATE_KEYS = new Set(["birthDate", "unionDate", "contractDate", "divorceDate"]);
const BOOL_KEYS = new Set(["fiscalResident", "regimeModified"]);

/** Valeur de la fiche → texte de la comparution (dates AAAA-MM-JJ, oui/non « true »/« false »). */
export function fromColumn(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "boolean") return String(value);
  const text = String(value).trim();
  return text || null;
}

/** Texte de la comparution → valeur de la colonne. */
export function toColumn(key: string, value: string | null): unknown {
  if (value === null || value.trim() === "") return null;
  const v = value.trim();
  if (DATE_KEYS.has(key)) return new Date(`${v.slice(0, 10)}T00:00:00.000Z`);
  if (BOOL_KEYS.has(key)) return v === "true";
  if (key === "civility") return v === "M" ? Civility.M : Civility.MME;
  if (key === "familyStatus") return v as FamilyStatus;
  return v;
}

const PACS_TO_COLUMN: Record<string, PacsRegime> = { PACS_SEPARATION: PacsRegime.SEPARATION, PACS_INDIVISION: PacsRegime.INDIVISION };
export const PACS_FROM_COLUMN: Record<string, string> = { SEPARATION: "PACS_SEPARATION", INDIVISION: "PACS_INDIVISION" };

/** Nom du champ dans le journal (« person.firstName »), pour retrouver qui l'a modifié. */
export function journalField(scope: FieldScope, key: string, pacs = false): string {
  if (scope === "person") return `person.${PERSON_COLUMNS[key as PersonFieldKey]}`;
  if (scope === "company") return `entreprise.${COMPANY_COLUMNS[key as CompanyFieldKey]}`;
  if (key === "regime") return pacs ? "client.pacsRegime" : "person.matrimonialRegime";
  return `client.${HOUSEHOLD_COLUMNS[key as Exclude<HouseholdFieldKey, "regime">]}`;
}

/* -------------------------------------------------------------------------- */
/*                                  Écriture                                  */
/* -------------------------------------------------------------------------- */

export interface FieldTarget {
  clientId: string;
  /** Personne visée (champ d'une personne) ; pour le régime du mariage, la personne principale. */
  personId?: string | null;
  entrepriseId?: string | null;
  scope: FieldScope;
  key: string;
  /** Foyer pacsé : le régime va sur le foyer, pas sur la personne. */
  pacs?: boolean;
}

/** Écrit un champ de la comparution dans la fiche (journalisé avec la source du contexte en cours). */
export async function writeField(target: FieldTarget, value: string | null): Promise<void> {
  const { scope, key } = target;
  if (scope === "person") {
    if (!target.personId) throw new Error("Personne manquante");
    await prisma.person.update({ where: { id: target.personId }, data: { [PERSON_COLUMNS[key as PersonFieldKey]]: toColumn(key, value) } });
    return;
  }
  if (scope === "company") {
    if (!target.entrepriseId) throw new Error("Société manquante");
    await prisma.entreprise.update({ where: { id: target.entrepriseId }, data: { [COMPANY_COLUMNS[key as CompanyFieldKey]]: toColumn(key, value) } });
    return;
  }
  if (key === "regime") {
    if (target.pacs) {
      await prisma.client.update({ where: { id: target.clientId }, data: { pacsRegime: value ? PACS_TO_COLUMN[value] ?? null : null } });
    } else {
      if (!target.personId) throw new Error("Personne manquante");
      await prisma.person.update({ where: { id: target.personId }, data: { matrimonialRegime: (value as MatrimonialRegime) || null } });
    }
    return;
  }
  const column = HOUSEHOLD_COLUMNS[key as Exclude<HouseholdFieldKey, "regime">];
  await prisma.client.update({ where: { id: target.clientId }, data: { [column]: toColumn(key, value) } });
}

/* -------------------------------------------------------------------------- */
/*                           Ce que l'IA a lu → fiche                         */
/* -------------------------------------------------------------------------- */

/** Champs où la pièce fait foi : une valeur différente du formulaire est corrigée d'après la pièce. */
export const PERSON_DOC_FIRST: PersonFieldKey[] = ["civility", "firstNames", "birthName", "birthDate", "birthCity", "birthCountry"];
export const HOUSEHOLD_DOC_FIRST: HouseholdFieldKey[] = ["unionPlace", "unionDate", "contractDate", "contractNotary"];
export const COMPANY_DOC_FIRST: CompanyFieldKey[] = ["capital", "rcsCity"];
/** Jamais lus dans une pièce : la profession et l'adresse viennent du client. */
const PERSON_NOT_READ: PersonFieldKey[] = ["profession", "address", "familyStatus", "fiscalResident"];

/** « JEAN PIERRE » → « Jean Pierre » ; une casse déjà mixte est gardée. */
export function niceName(value: string): string {
  if (value !== value.toLocaleUpperCase("fr-FR")) return value.trim();
  return value
    .toLocaleLowerCase("fr-FR")
    .replace(/(^|[\s'’-])(\p{L})/gu, (_, sep: string, letter: string) => sep + letter.toLocaleUpperCase("fr-FR"))
    .trim();
}

const equal = (key: string, a: string, b: string) => (DATE_KEYS.has(key) || key === "regime" || key === "civility" ? a === b : sameText(a, b));

export interface ReadingWrite {
  target: FieldTarget;
  value: string;
  documentId: string | null;
}

/**
 * Ce qu'une lecture change dans la fiche : un champ vide est rempli ; un champ où la pièce fait foi est corrigé
 * s'il diffère, sauf si le notaire ou l'équipe l'a fixé à la main depuis (leur choix l'emporte).
 */
export function readingWrites(
  candidates: Array<{ target: FieldTarget; value: string | null; current: string | null; docFirst: boolean; documentId: string | null }>,
  lockedFields: Set<string>,
): ReadingWrite[] {
  const writes: ReadingWrite[] = [];
  for (const c of candidates) {
    if (!c.value) continue;
    if (!c.current) {
      writes.push({ target: c.target, value: c.value, documentId: c.documentId });
      continue;
    }
    if (!c.docFirst || equal(c.target.key, c.value, c.current)) continue;
    const lockKey = `${c.target.personId ?? c.target.entrepriseId ?? c.target.clientId}|${journalField(c.target.scope, c.target.key, c.target.pacs)}`;
    if (lockedFields.has(lockKey)) continue;
    writes.push({ target: c.target, value: c.value, documentId: c.documentId });
  }
  return writes;
}

/** Écrit les valeurs lues, journalisées comme « lues par l'IA dans telle pièce ». */
export async function applyReadingWrites(writes: ReadingWrite[]): Promise<void> {
  for (const write of writes) {
    await withDataChanges({ source: DataChangeSource.AI, actorName: "Lecture des pièces", documentId: write.documentId }, () =>
      writeField(write.target, write.value),
    );
  }
}

/** Champs fixés à la main par le notaire ou l'équipe : la lecture suivante ne les écrase pas. */
export async function manuallySetFields(clientId: string): Promise<Set<string>> {
  const rows = await prisma.dataChange.findMany({
    where: { clientId, entity: { in: ["person", "entreprise", "client"] }, field: { not: null } },
    orderBy: { createdAt: "asc" },
    select: { personId: true, entrepriseId: true, clientId: true, field: true, source: true },
  });
  const last = new Map<string, DataChangeSource>();
  for (const row of rows) last.set(`${row.personId ?? row.entrepriseId ?? row.clientId}|${row.field}`, row.source);
  return new Set([...last].filter(([, source]) => source === DataChangeSource.NOTAIRE || source === DataChangeSource.TEAM).map(([key]) => key));
}

export { PERSON_NOT_READ };
