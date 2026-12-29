import { ProSignup } from "@/components/pro/pro-signup";
import { getCurrentUser } from "@/lib/auth-helpers";
import { getCurrentAffiliate } from "@/lib/affiliation/session";
import { hasProSignup } from "@/lib/affiliation/signup";

export const metadata = { title: "Inscription à l'Espace Pro", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await getCurrentUser();
  // « member » est lu une seule fois par l'écran : à la fin de l'inscription, l'écran de bienvenue doit rester affiché.
  const member = !!(user && (await getCurrentAffiliate()));
  const resume = !!user && !member && (await hasProSignup(user.email));
  return <ProSignup member={member} resumeEmail={resume ? user!.email : ""} />;
}
