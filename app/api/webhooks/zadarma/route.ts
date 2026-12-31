import { after, NextResponse } from "next/server";
import { callAnswered, callEnded, followsCall, incomingCall, knowsNumber } from "@/lib/telephony/calls";
import { relay, RELAY_HEADER, relayUrl } from "@/lib/telephony/relay";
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
  if (!["NOTIFY_START", "NOTIFY_ANSWER", "NOTIFY_END", "NOTIFY_OUT_END"].includes(form.event)) return NextResponse.json({});

  const relayed = request.headers.get(RELAY_HEADER);
  if (relayed) {
    // Le vrai site demande si l'appel est pour nous : parti d'ici, ou d'une personne qu'il ne connaît pas et nous si.
    const ours = (await followsCall(form)) || (relayed !== "connu" && !!(await knowsNumber(form)));
    return NextResponse.json(ours ? { taken: true, ...(await handle(form)) } : { taken: false });
  }
  if (relayUrl() && !(await followsCall(form))) {
    const known = await knowsNumber(form);
    // Un appel reçu d'un prospect d'ici reste ici. Un appel passé peut être parti de l'autre site, même vers un numéro connu.
    if (known === false || (known && form.event === "NOTIFY_OUT_END")) {
      const { taken, caller_name } = await relay(form, request.headers.get("signature") ?? "", known);
      if (taken) return NextResponse.json(caller_name ? { caller_name } : {});
    }
  }
  return NextResponse.json(await handle(form));
}

async function handle(form: Record<string, string>): Promise<{ caller_name?: string }> {
  if (form.event === "NOTIFY_START") {
    const { name, ring } = await incomingCall(form);
    after(ring);
    return name ? { caller_name: name.slice(0, 60) } : {};
  }
  if (form.event === "NOTIFY_ANSWER") await callAnswered(form);
  if (form.event === "NOTIFY_END" || form.event === "NOTIFY_OUT_END") await callEnded(form);
  return {};
}
