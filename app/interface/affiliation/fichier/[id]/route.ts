import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth-helpers";
import { generateSignedDownloadUrl } from "@/lib/utils/s3-client";

/** Facture ou RIB d'un retrait, ouvert par un administrateur : lien valable une minute. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireRole([Role.ADMINISTRATEUR]);
  } catch {
    return new NextResponse("Accès réservé à l'équipe.", { status: 403 });
  }
  const withdrawal = await prisma.affiliateWithdrawal.findUnique({ where: { id: (await params).id } });
  const rib = new URL(request.url).searchParams.get("type") === "rib";
  const key = rib ? withdrawal?.ribKey : withdrawal?.invoiceKey;
  if (!key) return new NextResponse("Ce fichier n'existe plus.", { status: 404 });
  const name = encodeURIComponent((rib ? withdrawal!.ribName : withdrawal!.invoiceName) ?? "document.pdf");
  return NextResponse.redirect(await generateSignedDownloadUrl(key, 60, `inline; filename*=UTF-8''${name}`));
}
