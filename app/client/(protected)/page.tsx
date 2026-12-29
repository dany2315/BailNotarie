import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth-helpers";
import { getClientProfilType } from "@/lib/auth-helpers";
import { ProfilType } from "@prisma/client";
import { getCurrentAffiliate } from "@/lib/affiliation/session";
import { hasProSignup } from "@/lib/affiliation/signup";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export default async function ClientRedirectPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/client/login");
  }

  const profilType = await getClientProfilType(user.id);

  if (!profilType) {
    // Connecté avec le code, mais sans fiche encore (adresse saisie sur l'accueil) : la fiche s'ouvre maintenant.
    if (user.role === "UTILISATEUR") {
      if (await getCurrentAffiliate()) redirect("/pro/espace");
      if (await hasProSignup(user.email)) redirect("/pro/inscription");
      redirect("/commencer/ouvrir");
    }
    redirect("/client/login");
  }

  // Rediriger selon le profilType
  if (profilType === ProfilType.PROPRIETAIRE) {
    redirect("/client/proprietaire");
  } else if (profilType === ProfilType.LOCATAIRE) {
    redirect("/client/locataire");
  }

  // Fallback : rediriger vers login
  redirect("/client/login");
}








