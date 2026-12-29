import { NextResponse } from "next/server";
import { callProspect } from "@/lib/actions/telephony";
import { requireStaff } from "@/lib/auth-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Lance un appel. Une adresse à part : une action serveur attendrait son tour derrière les autres demandes de la page. */
export async function POST(request: Request) {
  if (!(await requireStaff().then(() => true, () => false))) return NextResponse.json({ success: false, error: "Votre session a expiré. Reconnectez-vous." }, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) return NextResponse.json({ success: false, error: "Demande refusée." }, { status: 403 });
  const { id, post } = ((await request.json().catch(() => null)) ?? {}) as { id?: unknown; post?: unknown };
  if (typeof id !== "string") return NextResponse.json({ success: false, error: "Demande illisible." }, { status: 400 });
  return NextResponse.json(await callProspect(id, typeof post === "string" ? post : undefined));
}
