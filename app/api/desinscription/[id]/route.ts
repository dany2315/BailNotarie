import { NextResponse } from "next/server";
import { optOut } from "@/lib/prospection/server";

export const runtime = "nodejs";

/** « Se désabonner » de la messagerie (Gmail, Outlook) : un seul clic, sans page à ouvrir. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await optOut((await params).id.slice(0, 200));
    return new NextResponse(null, { status: 200 });
  } catch (error) {
    console.error("[prospection] désinscription non enregistrée", error);
    return new NextResponse(null, { status: 500 });
  }
}

/** Ouvert dans un navigateur : la page, sans rien changer (les antivirus ouvrent les liens tout seuls). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return NextResponse.redirect(new URL(`/desinscription/${encodeURIComponent((await params).id)}`, request.url));
}
