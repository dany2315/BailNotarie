"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth-helpers";
import { getActorName } from "@/lib/actions/bail-audit-log";
import { comedecAnswers } from "@/lib/comedec";
import { parseBirthPlace, type ComedecState } from "@/lib/utils/birth-commune";

/** Formulaire (sans compte) : la commune de naissance saisie est-elle raccordée ? Ne lit que la liste des communes. */
export async function comedecStateOf(birthPlace: unknown): Promise<ComedecState> {
  const parsed = z.string().max(200).safeParse(birthPlace);
  if (!parsed.success) return "UNKNOWN";
  return (await comedecAnswers([parsed.data]))[0].state;
}

const checkSchema = z.object({ birthPlace: z.string().trim().min(1).max(200), connected: z.boolean() });

/** Réponse lue sur le site officiel par l'équipe ou le notaire : gardée pour tous les dossiers de cette commune. */
export async function saveComedecCommune(data: unknown): Promise<{ success: true } | { success: false; error: string }> {
  const user = await requireRole([Role.ADMINISTRATEUR, Role.NOTAIRE]);
  const parsed = checkSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: "Données invalides" };
  const place = parseBirthPlace(parsed.data.birthPlace);
  if (!place || place.abroad) return { success: false, error: "La commune n'est pas reconnue dans ce lieu de naissance" };
  const values = { connected: parsed.data.connected, checkedAt: new Date(), checkedByName: getActorName(user) };
  await prisma.comedecCommune.upsert({
    where: { key: place.key },
    create: { key: place.key, name: place.name, department: place.department, ...values },
    update: values,
  });
  revalidatePath("/interface/baux", "layout");
  revalidatePath("/notaire/dossiers", "layout");
  return { success: true };
}
