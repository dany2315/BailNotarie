import { render } from "@react-email/components";
import { requireStaff } from "@/lib/auth-helpers";
import { ProspectEmail } from "@/lib/prospection/email";

/** Met en page l'e-mail tel qu'il sera reçu. Rien n'est envoyé ni gardé. */
export async function POST(request: Request) {
  if (!(await requireStaff().then(() => true, () => false))) return new Response("Accès refusé", { status: 403 });
  const input = await request.json().catch(() => null);
  if (!input || typeof input !== "object") return new Response("Message illisible", { status: 400 });
  const text = (key: string, max: number) => String((input as Record<string, unknown>)[key] ?? "").slice(0, max);
  const mail = ProspectEmail({ body: text("body", 20000), name: text("name", 80), role: text("role", 120), origin: text("origin", 300), unsubscribe: `/desinscription/${encodeURIComponent(text("id", 60))}` });
  const html = (await render(mail))
    .replace(/https:\/\/[^"]*\/logoSans\.png/g, "/logoSans.png")
    .replace(/href="https?:\/\/[^"/]+\/pro\//g, 'href="/pro/')
    .replace(/(\d) €/g, "$1\u00a0€")
    .replace(/ ([?!:;»])/g, (whole, sign, at, all) => (all.lastIndexOf("<", at) > all.lastIndexOf(">", at) ? whole : `\u00a0${sign}`))
    .replace("<head>", '<head><meta name="viewport" content="width=device-width"/><base target="_blank"/>');
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
