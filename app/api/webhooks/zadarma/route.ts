import { after, NextResponse } from "next/server";
import { callAnswered, callEnded, incomingCall } from "@/lib/telephony/calls";
import { phoneReady, validSignature } from "@/lib/telephony/zadarma";

export const dynamic = "force-dynamic";

/** Zadarma vérifie l'adresse en demandant de renvoyer un code. */
export function GET(request: Request) {
  const echo = new URL(request.url).searchParams.get("zd_echo") ?? "";
  // Un code simple seulement : cette adresse est publique et renvoie ce qu'on lui donne.
  if (!/^[\w.-]{1,200}$/.test(echo)) return new NextResponse(null, { status: 404 });
  return new NextResponse(echo, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export async function POST(request: Request) {
  if (!phoneReady()) return NextResponse.json({ error: "Téléphone non relié" }, { status: 503 });
  const form = Object.fromEntries(Array.from((await request.formData().catch(() => new FormData())).entries()).map(([k, v]) => [k, String(v)]));
  if (!validSignature(form, request.headers.get("signature"))) return NextResponse.json({ error: "Signature refusée" }, { status: 401 });
  if (form.event === "NOTIFY_START") {
    const { name, ring } = await incomingCall(form);
    after(ring);
    return NextResponse.json(name ? { caller_name: name.slice(0, 60) } : {});
  }
  if (form.event === "NOTIFY_ANSWER") await callAnswered(form);
  if (form.event === "NOTIFY_END" || form.event === "NOTIFY_OUT_END") await callEnded(form);
  return NextResponse.json({});
}
