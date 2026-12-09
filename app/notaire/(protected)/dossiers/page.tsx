import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth-helpers";
import { notaireDossierList } from "@/lib/notaire/dossier-list";
import { NotaireDossiersList, dossierHref } from "@/components/notaire/notaire-dossiers-list";
import { DOSSIER_FILTER_TABS, type DossierFilterTab } from "@/lib/utils/bails-labels";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/** Tous les dossiers confiés au notaire. Chaque dossier s'ouvre sur sa propre page (/notaire/dossiers/<id>). */
export default async function NotaireDossiersPage({
  searchParams,
}: {
  searchParams: Promise<{ dossierId?: string; statut?: string }>;
}) {
  const { dossierId, statut } = await searchParams;
  // Anciens liens (e-mails déjà envoyés, notifications) : /notaire/dossiers?dossierId=<id>
  if (dossierId) redirect(dossierHref(dossierId));

  const user = await getCurrentUser();
  if (!user) return null;
  const list = await notaireDossierList(user.id);
  const initialTab = DOSSIER_FILTER_TABS.some((t) => t.value === statut) ? (statut as DossierFilterTab) : "en_cours";

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-5 px-4 py-5 pb-10 sm:px-6 lg:py-7">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">Dossiers</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {list.length === 0
            ? "Les dossiers qui vous sont confiés apparaîtront ici."
            : `${list.length} dossier${list.length > 1 ? "s" : ""} qui vous ${list.length > 1 ? "sont confiés" : "est confié"}`}
        </p>
      </div>
      <NotaireDossiersList list={list} initialTab={initialTab} />
    </div>
  );
}
