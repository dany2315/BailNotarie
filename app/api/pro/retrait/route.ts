import { NextResponse } from "next/server";
import { getCurrentAffiliate } from "@/lib/affiliation/session";
import { WithdrawalError, requestWithdrawal } from "@/lib/affiliation/withdrawals";

export const runtime = "nodejs";

/** Demande de retrait : facture, et au premier retrait IBAN et RIB. Une route plutôt qu'une action : les fichiers dépassent 1 Mo. */
export async function POST(request: Request) {
  // Formulaire envoyé depuis un autre site : refusé.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) {
    return NextResponse.json({ error: "Demande refusée." }, { status: 403 });
  }
  const pro = await getCurrentAffiliate();
  if (!pro) return NextResponse.json({ error: "Reconnectez-vous pour continuer." }, { status: 401 });
  try {
    const withdrawal = await requestWithdrawal(pro, await request.formData());
    return NextResponse.json({ success: true, id: withdrawal.id });
  } catch (error) {
    if (error instanceof WithdrawalError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("[affiliation] retrait non enregistré", error);
    return NextResponse.json({ error: "Votre demande n'a pas pu être envoyée. Réessayez dans un instant." }, { status: 500 });
  }
}
