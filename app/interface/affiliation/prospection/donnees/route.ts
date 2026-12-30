import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth-helpers";
import { saveProspection } from "@/lib/actions/prospection";
import type { Patch } from "@/lib/prospection/patch";
import { loadAsleep, loadEventTexts, loadProspectionState } from "@/lib/prospection/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const staff = () => requireStaff().then(() => true, () => false);
const HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store" };

/** Ce qui sert dès l'ouverture, ou le reste de la liste (« ?partie=reste »). Envoyé par morceaux : la liste peut dépasser la taille permise pour une réponse d'un bloc. */
export async function GET(request: Request) {
  if (!(await staff())) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  const bytes = new TextEncoder().encode(JSON.stringify(await (new URL(request.url).searchParams.get("partie") === "reste" ? loadAsleep() : loadProspectionState())));
  let at = 0;
  return new Response(new ReadableStream({
    pull(controller) {
      if (at >= bytes.length) return controller.close();
      controller.enqueue(bytes.subarray(at, (at += 256 * 1024)));
    },
  }), { headers: HEADERS });
}

/** Les messages complets de quelques fiches. */
export async function POST(request: Request) {
  if (!(await staff())) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  const ids = ((await request.json().catch(() => null)) as { ids?: unknown } | null)?.ids;
  if (!Array.isArray(ids) || ids.length > 500 || !ids.every((x) => typeof x === "string")) return NextResponse.json({ error: "Demande illisible" }, { status: 400 });
  return new Response(JSON.stringify(await loadEventTexts(ids)), { headers: HEADERS });
}

/** Enregistre ce que l'équipe vient de changer. */
export async function PUT(request: Request) {
  if (!(await staff())) return NextResponse.json({ success: false, error: "Votre session a expiré. Reconnectez-vous." }, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) return NextResponse.json({ success: false, error: "Demande refusée." }, { status: 403 });
  const patch = (await request.json().catch(() => null)) as Patch | null;
  if (!patch) return NextResponse.json({ success: false, error: "Demande illisible." }, { status: 400 });
  return NextResponse.json(await saveProspection(patch));
}
