import { ProSignup, type ProPrefill } from "@/components/pro/pro-signup";
import { getCurrentUser } from "@/lib/auth-helpers";
import { getCurrentAffiliate } from "@/lib/affiliation/session";
import { hasProSignup } from "@/lib/affiliation/signup";
import { JOBS } from "@/lib/affiliation/types";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Inscription à l'Espace Pro", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Lien d'invitation : la personne retrouve ce qu'elle nous a déjà donné. Plus rien dès que son compte existe. */
async function prefill(id: unknown): Promise<ProPrefill | null> {
  if (typeof id !== "string" || !id || id.length > 64) return null;
  const p = await prisma.prospect.findUnique({ where: { id }, select: { email: true, prenom: true, nom: true, telephone: true, metier: true, siret: true, affiliateId: true, optedOut: true } });
  if (!p || p.affiliateId || p.optedOut) return null;
  const digits = p.telephone.replace(/\s/g, "");
  return { email: p.email, first: p.prenom, last: p.nom, phone: /^0\d{9}$/.test(digits) ? `+33${digits.slice(1)}` : "", job: JOBS.includes(p.metier) ? p.metier : "", siret: p.siret };
}

export default async function Page({ searchParams }: { searchParams: Promise<{ de?: string | string[] }> }) {
  const user = await getCurrentUser();
  // « member » est lu une seule fois par l'écran : à la fin de l'inscription, l'écran de bienvenue doit rester affiché.
  const member = !!(user && (await getCurrentAffiliate()));
  const resume = !!user && !member && (await hasProSignup(user.email));
  const known = member ? null : await prefill((await searchParams).de);
  return <ProSignup member={member} resumeEmail={resume ? user!.email : ""} known={known} />;
}
