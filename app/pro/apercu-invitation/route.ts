import { render } from "@react-email/components";
import { invitationMail } from "@/lib/affiliation/emails";
import { proUrl } from "@/lib/affiliation/format";
import { getCurrentAffiliate } from "@/lib/affiliation/session";

/** L'invitation telle que le propriétaire la recevra. Rien n'est envoyé. */
export async function GET(request: Request) {
  const pro = await getCurrentAffiliate();
  if (!pro) return new Response("Reconnectez-vous.", { status: 401 });
  const name = new URL(request.url).searchParams.get("nom")?.trim().slice(0, 80) ?? "";
  const mail = invitationMail({ name, company: pro.company, contact: `${pro.firstName} ${pro.lastName}`, link: proUrl(pro.code) });
  const html = (await render(mail.react)).replace("<head>", '<head><meta name="viewport" content="width=device-width"/><base target="_blank"/>');
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
