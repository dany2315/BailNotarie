import { NextResponse } from "next/server";
import { callProspect } from "@/lib/actions/telephony";
import { requireStaff } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** L'appel lancé à cette heure est-il fini ? Zadarma l'annonce, et la fin est notée dans la fiche. */
export async function GET(request: Request) {
  if (!(await requireStaff().then(() => true, () => false))) return NextResponse.json({ ended: null }, { status: 403 });
  const query = new URL(request.url).searchParams;
  const since = Number(query.get("depuis"));
  if (!query.get("id") || !(since > 0)) return NextResponse.json({ ended: null }, { status: 400 });
  const end = await prisma.prospectEvent.findFirst({ where: { prospectId: query.get("id")!, kind: "ligne", title: { startsWith: "Appel passé" }, createdAt: { gte: new Date(since) } }, orderBy: { createdAt: "desc" }, select: { title: true } });
  return NextResponse.json({ ended: end?.title ?? null });
}

/** Lance un appel. Une adresse à part : une action serveur attendrait son tour derrière les autres demandes de la page. */
export async function POST(request: Request) {
  if (!(await requireStaff().then(() => true, () => false))) return NextResponse.json({ success: false, error: "Votre session a expiré. Reconnectez-vous." }, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) return NextResponse.json({ success: false, error: "Demande refusée." }, { status: 403 });
  const { id, post } = ((await request.json().catch(() => null)) ?? {}) as { id?: unknown; post?: unknown };
  if (typeof id !== "string") return NextResponse.json({ success: false, error: "Demande illisible." }, { status: 400 });
  return NextResponse.json(await callProspect(id, typeof post === "string" ? post : undefined));
}
