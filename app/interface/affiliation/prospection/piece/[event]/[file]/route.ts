import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth-helpers";
import { inboundClient } from "@/lib/prospection/reception";
import type { MailMeta } from "@/lib/prospection/rules";

/** Pièce jointe d'une réponse : gardée chez Resend, ouverte par un lien de courte durée. */
export async function GET(_: Request, { params }: { params: Promise<{ event: string; file: string }> }) {
  if (!(await requireStaff().then(() => true, () => false))) return new NextResponse("Accès réservé à l'équipe.", { status: 403 });
  const { event, file } = await params;
  const row = await prisma.prospectEvent.findUnique({ where: { id: event }, select: { messageId: true, meta: true } });
  const known = (row?.meta as MailMeta | null)?.files?.some((f) => f.id === file);
  const client = inboundClient();
  if (!row?.messageId || !known || !client) return new NextResponse("Ce fichier n'existe plus.", { status: 404 });
  const { data } = await client.emails.receiving.attachments.get({ emailId: row.messageId, id: file });
  if (!data?.download_url?.startsWith("https://")) return new NextResponse("Ce fichier n'est plus disponible.", { status: 404 });
  return NextResponse.redirect(data.download_url, { headers: { "Cache-Control": "private, no-store" } });
}
