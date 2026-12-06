import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { AppShell } from "@/components/shell/app-shell";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { getCurrentUser } from "@/lib/auth-helpers"; // ton helper
import { Role } from "@prisma/client";
import type { Metadata } from "next";
import { NO_INDEX_METADATA } from "@/lib/seo/no-index";

// Appli « écran d'accueil » de l'équipe : nécessaire sur iPhone pour recevoir les alertes.
export const metadata: Metadata = {
  ...NO_INDEX_METADATA,
  manifest: "/interface.webmanifest",
  appleWebApp: { capable: true, title: "BailNotarie", statusBarStyle: "default" },
};

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";


// ❗ Pas de "use client" : layout = server component
export default async function InterfaceLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();

  if (!user) {
    // Revenir sur la page demandée après connexion (posée par middleware.ts).
    const requested = (await headers()).get("x-pathname");
    redirect(requested && requested !== "/interface" ? `/login?next=${encodeURIComponent(requested)}` : "/login");
  }

  if(user.role !== Role.ADMINISTRATEUR) {
    redirect("/login");
  }

  return (
    <AppShell>
      <div className="space-y-6">
        {children}
      </div>
    </AppShell>
  );
}
