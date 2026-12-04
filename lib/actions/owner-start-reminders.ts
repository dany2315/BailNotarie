"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ClientType, CommentTarget, IntakeStatus, ProfilType, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireRole, requireStaff } from "@/lib/auth-helpers";
import { resendSendEmail } from "@/lib/resend-rate-limited";
import MailRelance from "@/emails/mail-relance";
import { RELANCE_BODY_MAX, relanceEmailContent } from "@/lib/utils/relance-content";
import { getClientGreetingName } from "@/lib/actions/bail-audit-log";

/**
 * Relance d'un propriétaire venu par le site, dont le formulaire n'est pas envoyé : il a saisi son code puis s'est
 * arrêté, sans rien remplir ou en cours de route. Pas de dossier ouvert pour lui : la relance est rattachée à sa
 * fiche et à son lien de formulaire (nombre d'envois, date du dernier), sans rien d'autre à créer.
 */

const BASE_URL = () => process.env.NEXT_PUBLIC_URL || "http://localhost:3000";

/**
 * Chaque relance laisse une note interne sur la fiche (qui, quand, à quelle adresse) : la trace se lit dans les notes,
 * et la carte de relance en tire la liste des envois. Le début du texte sert à les retrouver : ne pas le changer.
 */
const RELANCE_NOTE_PREFIX = "Relance par e-mail envoyée";

export type OwnerStartReminder = {
  clientId: string;
  email: string | null;
  name: string;
  /** Adresse du bien, si elle est déjà renseignée (sinon vide). */
  address: string;
  /** Rien de rempli (OWNER_START) ou formulaire commencé (OWNER_FORM) : l'e-mail n'est pas le même. */
  reason: "OWNER_START" | "OWNER_FORM";
  /** Un dossier (bail) existe déjà, créé par le formulaire en cours. */
  hasDossier: boolean;
  /** Où en est la personne, dans l'ordre du formulaire. */
  steps: Array<{ label: string; done: boolean }>;
  /** Date à laquelle la personne a saisi son code (création de sa fiche). */
  startedAt: string;
  sentCount: number;
  lastSentAt: string | null;
  /** Relances tracées (les plus récentes d'abord) : date et auteur. Les envois d'avant la trace ne sont que comptés. */
  history: Array<{ at: string; by: string }>;
  subject: string;
  /** Texte prévu, modifiable avant l'envoi (paragraphes séparés par une ligne vide). */
  body: string;
};

async function loadOwnerStart(clientId: string) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      type: true,
      profilType: true,
      createdAt: true,
      users: { where: { emailVerified: true }, take: 1, select: { id: true } },
      persons: { orderBy: { isPrimary: "desc" }, select: { firstName: true, lastName: true, email: true, isPrimary: true } },
      entreprise: { select: { legalName: true, name: true, email: true } },
      ownedProperties: { take: 1, orderBy: { createdAt: "desc" }, select: { fullAddress: true, label: true } },
      intakeLinks: {
        where: { target: "OWNER" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true, token: true, status: true, propertyId: true, bailId: true, formEmailCount: true, lastFormEmailSentAt: true, property: { select: { fullAddress: true, label: true } } },
      },
    },
  });
  if (!client || client.profilType !== ProfilType.PROPRIETAIRE) return null;
  const intake = client.intakeLinks[0];
  if (!intake || intake.status !== IntakeStatus.PENDING) return null;

  const primary = client.persons.find((p) => p.isPrimary) || client.persons[0];
  const isCompany = client.type === ClientType.PERSONNE_MORALE;
  const email = (isCompany ? client.entreprise?.email : primary?.email) || primary?.email || null;
  const hasIdentity = isCompany ? !!(client.entreprise?.legalName || client.entreprise?.name) : !!(primary?.firstName || primary?.lastName);
  const property = intake.property || client.ownedProperties[0] || null;
  const hasProperty = !!(intake.propertyId || property);
  const hasBail = !!intake.bailId;
  const reason: OwnerStartReminder["reason"] = hasIdentity || hasProperty || hasBail ? "OWNER_FORM" : "OWNER_START";
  const address = property?.fullAddress || property?.label || "";
  const name = getClientGreetingName(client as any) || "";
  return { client, intake, email, name, reason, address, steps: [
    // Faux pour les fiches créées avant que la fiche n'attende le code, ou par l'équipe : on ne l'affirme que s'il a été saisi.
    { label: "Code saisi", done: client.users.length > 0 },
    { label: isCompany ? "Société renseignée" : "Identité renseignée", done: hasIdentity },
    { label: "Bien renseigné", done: hasProperty },
    { label: "Bail renseigné", done: hasBail },
    { label: "Formulaire envoyé", done: false },
  ] };
}

/** Ce que la fenêtre « Relancer » montre : où en est la personne, et l'e-mail prévu. Null si rien à relancer. */
export async function getOwnerStartReminder(clientId: string): Promise<OwnerStartReminder | null> {
  await requireStaff();
  const data = await loadOwnerStart(clientId);
  if (!data) return null;
  const content = relanceEmailContent({ reason: data.reason, name: data.name, address: data.address, actionUrl: "" });
  const notes = await prisma.commentInterface.findMany({
    where: { target: CommentTarget.CLIENT, targetId: clientId, body: { startsWith: RELANCE_NOTE_PREFIX } },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { createdAt: true, createdBy: { select: { name: true, email: true } } },
  });
  return {
    clientId,
    email: data.email,
    name: data.name,
    address: data.address,
    reason: data.reason,
    hasDossier: !!data.intake.bailId,
    steps: data.steps,
    startedAt: data.client.createdAt.toISOString(),
    sentCount: data.intake.formEmailCount,
    lastSentAt: data.intake.lastFormEmailSentAt?.toISOString() ?? null,
    history: notes.map((n) => ({ at: n.createdAt.toISOString(), by: n.createdBy?.name || n.createdBy?.email || "L'équipe" })),
    subject: content.subject,
    body: content.paragraphs.join("\n\n"),
  };
}

const sendSchema = z.object({
  clientId: z.string().min(1),
  body: z.string().trim().max(RELANCE_BODY_MAX).optional(),
  note: z.string().trim().max(1000).optional(),
});

/** Envoie la relance par e-mail et la compte sur le lien du formulaire (« relancé N fois, dernière le … »). */
export async function sendOwnerStartReminder(data: unknown): Promise<{ success: true; email: string } | { success: false; error: string }> {
  const user = await requireRole([Role.ADMINISTRATEUR]);
  const parsed = sendSchema.safeParse(data);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message || "Données invalides" };
  const { clientId, body, note } = parsed.data;

  const owner = await loadOwnerStart(clientId);
  if (!owner) return { success: false, error: "Ce propriétaire a déjà envoyé son formulaire, ou n'en a pas en cours." };
  if (!owner.email) return { success: false, error: "Ce propriétaire n'a pas d'adresse e-mail." };

  const actionUrl = `${BASE_URL()}/intakes/${owner.intake.token}`;
  const props = { reason: owner.reason, name: owner.name, address: owner.address, actionUrl, note: note || undefined, body: body || undefined };
  try {
    const result = await resendSendEmail({
      from: "BailNotarie – Équipe <contact@bailnotarie.fr>",
      to: owner.email,
      subject: relanceEmailContent(props).subject,
      react: MailRelance(props),
    });
    if (result.error) throw new Error(result.error.message);
  } catch (error) {
    console.error("[sendOwnerStartReminder]", error);
    return { success: false, error: `Envoi impossible à ${owner.email}` };
  }

  const now = new Date();
  await prisma.intakeLink.update({ where: { id: owner.intake.id }, data: { formEmailCount: { increment: 1 }, lastFormEmailSentAt: now } });
  await prisma.intakeLink.updateMany({ where: { id: owner.intake.id, formEmailSentAt: null }, data: { formEmailSentAt: now } });
  await prisma.commentInterface
    .create({
      data: {
        target: CommentTarget.CLIENT,
        targetId: clientId,
        createdById: user.id,
        body: [
          `${RELANCE_NOTE_PREFIX} à ${owner.email} (${owner.reason === "OWNER_START" ? "dossier pas encore commencé" : "formulaire commencé, pas envoyé"}).`,
          note ? `Mot ajouté : « ${note} »` : null,
        ].filter(Boolean).join("\n"),
      },
    })
    // L'e-mail est parti et compté : une note manquée ne doit pas faire croire à un échec.
    .catch((error) => console.error("[sendOwnerStartReminder] note", error));

  revalidatePath("/interface/clients");
  revalidatePath(`/interface/clients/${clientId}`);
  return { success: true, email: owner.email };
}
