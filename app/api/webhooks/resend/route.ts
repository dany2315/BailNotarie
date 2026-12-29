import { NextRequest, NextResponse } from "next/server";
import { resend } from "@/lib/resend";
import { handleResendEvent, type ResendWebhookEvent } from "@/lib/email-status";

// Le corps brut est nécessaire pour vérifier la signature : pas de cache, pas d'exécution en périphérie.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Retours de distribution des e-mails, envoyés par Resend (un webhook par environnement : production et staging,
 * chacun avec les événements email.delivered, email.bounced et email.complained, plus email.opened et email.received (réponses) pour la prospection ; son secret de signature va dans
 * RESEND_WEBHOOK_SECRET de l'environnement). Chaque environnement ne garde que les retours de ses propres envois.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[Resend] RESEND_WEBHOOK_SECRET manquant : retour ignoré");
    return NextResponse.json({ error: "Webhook non configuré" }, { status: 500 });
  }

  const payload = await req.text();
  let event: ResendWebhookEvent;
  try {
    event = resend.webhooks.verify({
      payload,
      headers: {
        id: req.headers.get("svix-id") ?? "",
        timestamp: req.headers.get("svix-timestamp") ?? "",
        signature: req.headers.get("svix-signature") ?? "",
      },
      webhookSecret: secret,
    }) as ResendWebhookEvent;
  } catch {
    return NextResponse.json({ error: "Signature invalide" }, { status: 400 });
  }

  try {
    const result = await handleResendEvent(event);
    return NextResponse.json(result);
  } catch (error: any) {
    // Erreur de notre côté : réponse 500 pour que Resend renvoie l'événement plus tard.
    console.error("[Resend] Erreur webhook:", error?.message);
    return NextResponse.json({ error: "Erreur de traitement" }, { status: 500 });
  }
}
