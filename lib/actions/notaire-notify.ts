"use server";

import { revalidatePath } from "next/cache";
import { Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth-helpers";
import { resendSendEmail } from "@/lib/resend-rate-limited";
import { loadNotaireViewForBail } from "@/lib/notaire/dossier-view";
import { loadDiagnosticState } from "@/lib/diagnostics/state";
import { notaireUpdateContent, type NotaireUpdateContent } from "@/lib/notaire/dossier-update-content";
import MailNotaireDossierUpdate from "@/emails/mail-notaire-dossier-update";

type Fail = { success: false; error: string };
const STAFF = [Role.ADMINISTRATEUR, Role.OPERATEUR];
const BASE_URL = () => process.env.NEXT_PUBLIC_URL || "https://www.bailnotarie.fr";

/** Le notaire assigné au dossier et l'e-mail tel qu'il partirait (données à jour). */
async function draftFor(bailId: string) {
  const assignment = await prisma.dossierNotaireAssignment.findFirst({
    where: { bailId },
    orderBy: { assignedAt: "desc" },
    select: { notaire: { select: { name: true, email: true } } },
  });
  if (!assignment?.notaire) return null;
  const view = await loadNotaireViewForBail(bailId);
  if (!view) return null;
  // Diagnostics encore à demander au propriétaire : le dossier n'est pas complet tant qu'ils manquent.
  const bail = await prisma.bail.findUnique({ where: { id: bailId }, select: { propertyId: true, bailFamily: true } });
  const diagnostics = bail ? await loadDiagnosticState(bail.propertyId, bail.bailFamily === "COMMERCIAL").catch(() => null) : null;
  const awaited = (diagnostics?.items ?? []).filter((item) => item.who === "owner").map((item) => item.label);
  return { notaire: { name: assignment.notaire.name, email: assignment.notaire.email }, content: notaireUpdateContent(view, BASE_URL(), awaited) };
}

/** Aperçu de l'e-mail « dossier complet » au notaire déjà assigné. */
export async function previewNotaireUpdate(
  bailId: string,
): Promise<{ success: true; data: { notaire: { name: string | null; email: string }; content: NotaireUpdateContent } } | Fail> {
  await requireRole(STAFF);
  const parsed = z.string().min(1).safeParse(bailId);
  if (!parsed.success) return { success: false, error: "Dossier introuvable" };
  const draft = await draftFor(parsed.data);
  if (!draft) return { success: false, error: "Aucun notaire n'est assigné à ce dossier." };
  return { success: true, data: draft };
}

const notifySchema = z.object({
  bailId: z.string().min(1),
  note: z.string().trim().max(1000, "Le mot est trop long (1 000 caractères au plus).").optional(),
});

/** Envoie au notaire assigné l'e-mail « dossier complet », avec tout le dossier, et le note dans le dossier. */
export async function notifyNotaireDossier(data: unknown): Promise<{ success: true; data: { email: string } } | Fail> {
  const user = await requireRole(STAFF);
  const parsed = notifySchema.safeParse(data);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message || "Données invalides" };
  const { bailId, note } = parsed.data;
  const draft = await draftFor(bailId);
  if (!draft) return { success: false, error: "Aucun notaire n'est assigné à ce dossier." };

  const result = await resendSendEmail({
    from: "BailNotarie – Équipe <contact@bailnotarie.fr>",
    to: draft.notaire.email,
    subject: draft.content.subject,
    react: MailNotaireDossierUpdate({ content: draft.content, note: note || null }),
  });
  if (result?.error) return { success: false, error: "L'e-mail n'a pas pu partir. Réessayez dans un instant." };

  // Trace dans les notes internes du dossier (qui a prévenu le notaire, quand, avec quel mot).
  await prisma.commentInterface.create({
    data: {
      target: "BAIL",
      targetId: bailId,
      createdById: user.id,
      body: `Notaire prévenu par e-mail (${draft.content.title.toLowerCase()}) : ${draft.notaire.name || draft.notaire.email}.${note ? ` Mot ajouté : « ${note} »` : ""}`,
    },
  });

  revalidatePath(`/interface/baux/${bailId}`);
  return { success: true, data: { email: draft.notaire.email } };
}
