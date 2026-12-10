"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { DataChangeSource, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withDataChanges } from "@/lib/fiche/journal";
import { writeField } from "@/lib/comparution/fiche";
import { getActorName } from "@/lib/actions/bail-audit-log";
import { comparutionAccess, loadComparutionState } from "@/lib/comparution/state";
import { requestComparutionReading } from "@/lib/comparution/reading";
import {
  COMPANY_FIELDS,
  FAMILY_STATUS_OPTIONS,
  HOUSEHOLD_FIELDS,
  MARRIAGE_REGIMES,
  PACS_REGIMES,
  PERSON_FIELDS,
  type ComparutionState,
} from "@/lib/comparution/model";

type Result = { success: true; state: ComparutionState } | { success: false; error: string };

const id = z.string().min(1).max(64);

const LOAD_FAILED = "La comparution n'a pas pu être chargée. Rechargez la page ; si cela continue, prévenez l'équipe.";

async function stateFor(assignmentId: string): Promise<Result> {
  try {
    const access = await comparutionAccess(assignmentId);
    if (!access) return { success: false, error: "Accès refusé" };
    const state = await loadComparutionState(access.assignmentId, access.bailId);
    return state ? { success: true, state } : { success: false, error: "Dossier introuvable" };
  } catch (error) {
    // Une erreur ne doit jamais laisser la vérification tourner sans fin : on la dit au notaire.
    console.error("[comparution] chargement impossible", error);
    return { success: false, error: LOAD_FAILED };
  }
}

/** État de la comparution (relu pendant une lecture en cours). */
export async function getComparution(assignmentId: unknown): Promise<Result> {
  const parsed = id.safeParse(assignmentId);
  if (!parsed.success) return { success: false, error: "Dossier invalide" };
  return stateFor(parsed.data);
}

const readSchema = z.object({ assignmentId: id, clientId: id, force: z.boolean().optional() });

/** Lecture des pièces d'une partie : à l'ouverture (si pas encore faite) ou « Relire les pièces ». */
export async function startComparutionReading(data: unknown): Promise<Result> {
  const parsed = readSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: "Données invalides" };
  try {
    const access = await comparutionAccess(parsed.data.assignmentId);
    if (!access) return { success: false, error: "Accès refusé" };
    const result = await requestComparutionReading(access.bailId, parsed.data.clientId, {
      force: parsed.data.force,
      actor: { id: access.user.id, name: getActorName(access.user) },
    });
    if ("error" in result) return { success: false, error: result.error };
  } catch (error) {
    console.error("[comparution] lecture des pièces impossible", error);
    return { success: false, error: "La lecture des pièces n'a pas pu démarrer. Réessayez dans un instant." };
  }
  return stateFor(parsed.data.assignmentId);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const VALUE_RULES: Record<string, (v: string) => boolean> = {
  civility: (v) => v === "M" || v === "MME",
  familyStatus: (v) => FAMILY_STATUS_OPTIONS.some((o) => o.value === v),
  regime: (v) => [...MARRIAGE_REGIMES, ...PACS_REGIMES].some((o) => o.value === v),
  fiscalResident: (v) => v === "true" || v === "false",
  regimeModified: (v) => v === "true" || v === "false",
  birthDate: (v) => DATE.test(v),
  unionDate: (v) => DATE.test(v),
  contractDate: (v) => DATE.test(v),
  divorceDate: (v) => DATE.test(v),
};

const saveSchema = z
  .object({
    assignmentId: id,
    clientId: id,
    personId: id.optional(),
    scope: z.enum(["person", "household", "company"]),
    key: z.string().min(1).max(40),
    /** null : on vide le champ. */
    value: z.string().trim().max(400).nullable(),
  })
  .refine(
    (d) =>
      d.scope === "person"
        ? !!d.personId && (PERSON_FIELDS as readonly string[]).includes(d.key)
        : (d.scope === "household" ? (HOUSEHOLD_FIELDS as readonly string[]) : (COMPANY_FIELDS as readonly string[])).includes(d.key),
    { message: "Champ inconnu" },
  )
  .refine((d) => !d.value || !VALUE_RULES[d.key] || VALUE_RULES[d.key](d.value), { message: "Valeur invalide" });

/**
 * Le notaire complète ou corrige la fiche du client depuis la vérification : la valeur est écrite dans la fiche
 * (une seule source), et le journal garde l'ancienne valeur, l'auteur et la date.
 */
export async function saveComparutionField(data: unknown): Promise<Result> {
  const parsed = saveSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message || "Données invalides" };
  const { assignmentId, clientId, personId, scope, key, value } = parsed.data;
  const access = await comparutionAccess(assignmentId);
  if (!access) return { success: false, error: "Accès refusé" };

  // La partie et la personne doivent appartenir au dossier.
  const party = await prisma.client.findFirst({
    where: { id: clientId, bails: { some: { id: access.bailId } } },
    select: {
      id: true,
      persons: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: { id: true, familyStatus: true } },
      entreprise: { select: { id: true } },
    },
  });
  if (!party) return { success: false, error: "Partie introuvable dans ce dossier" };
  if (scope === "person" && !party.persons.some((p) => p.id === personId)) return { success: false, error: "Personne introuvable" };
  if (scope === "company" && !party.entreprise) return { success: false, error: "Société introuvable" };
  const primary = party.persons[0];
  const pacs = primary?.familyStatus === "PACS";

  try {
    await withDataChanges(
      {
        source: access.user.role === Role.NOTAIRE ? DataChangeSource.NOTAIRE : DataChangeSource.TEAM,
        actorId: access.user.id,
        actorName: getActorName(access.user),
      },
      () =>
        writeField(
          {
            clientId,
            personId: scope === "person" ? personId : key === "regime" ? primary?.id ?? null : null,
            entrepriseId: party.entreprise?.id ?? null,
            scope,
            key,
            pacs,
          },
          value,
        ),
    );
  } catch (error) {
    console.error("[comparution] enregistrement", error);
    return { success: false, error: "Enregistrement impossible : réessayez." };
  }
  revalidatePath("/notaire/dossiers");
  return stateFor(assignmentId);
}
