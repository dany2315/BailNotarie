import { getCurrentUser } from "@/lib/auth-helpers";
import { redirect } from "next/navigation";
import { Role } from "@prisma/client";
import { cookies } from "next/headers";
import { NotaireSidebar } from "@/components/notaire/notaire-sidebar";
import { NOTAIRE_SIDEBAR_COOKIE } from "@/lib/notaire/dossier-links";
import { notaireDossierList } from "@/lib/notaire/dossier-list";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/** Espace notaire : le menu latéral (tableau de bord, dossiers, et les menus à venir) et la page. */
export default async function NotaireProtectedLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || user.role !== Role.NOTAIRE) redirect("/notaire/login");
  const list = await notaireDossierList(user.id);
  // Menu replié sur ordinateur : retenu par cookie, pour l'afficher replié dès le premier rendu.
  const collapsed = (await cookies()).get(NOTAIRE_SIDEBAR_COOKIE)?.value === "replie";

  return (
    <div className="flex h-dvh flex-col overflow-hidden lg:flex-row">
      <NotaireSidebar list={list} user={{ name: user.name ?? null, email: user.email }} defaultCollapsed={collapsed} />
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-muted/25 pb-[env(safe-area-inset-bottom)]">{children}</main>
    </div>
  );
}
