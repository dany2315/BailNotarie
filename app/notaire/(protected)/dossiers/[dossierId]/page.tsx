import Link from "next/link";
import { ChevronLeft, FileText } from "lucide-react";
import { getCurrentUser } from "@/lib/auth-helpers";
import { getNotaireArchivedDocuments, getNotaireComplementRequests, getNotaireReminders } from "@/lib/actions/complement-requests";
import { loadNotaireDossier } from "@/lib/notaire/dossier-view";
import { notaireFormWaits } from "@/lib/notaire/form-reminders";
import { notaireDossierList } from "@/lib/notaire/dossier-list";
import { NotaireDossierPanel } from "@/components/notaire/notaire-dossier-panel";
import { loadNotaireJournal } from "@/lib/bail/history";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/** Fiche d'un dossier confié au notaire. */
export default async function NotaireDossierPage({ params }: { params: Promise<{ dossierId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return null;
  const { dossierId } = await params;
  const list = await notaireDossierList(user.id);
  // Lien vers un dossier inconnu ou confié à un autre notaire : on le dit, sans rien ouvrir (m33).
  const view = list.some((d) => d.id === dossierId) ? await loadNotaireDossier(dossierId) : null;

  if (!view) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <FileText className="size-5" />
          </span>
          <p className="mt-4 text-[15px] font-semibold">Dossier introuvable</p>
          <p className="mt-1 text-[13.5px] text-muted-foreground">Ce lien ne correspond à aucun dossier qui vous est confié.</p>
          <Link href="/notaire/dossiers" className="mt-4 inline-block text-[13.5px] font-medium text-primary hover:underline">
            Voir tous les dossiers
          </Link>
        </div>
      </div>
    );
  }

  // Tout ce qui accompagne le dossier se charge en même temps, et non l'un après l'autre.
  const bailId = view.bailId;
  const [requests, archived, journal, formWaits, reminders] = bailId
    ? await Promise.all([
        getNotaireComplementRequests(bailId),
        getNotaireArchivedDocuments(bailId),
        loadNotaireJournal(bailId),
        notaireFormWaits([bailId], user.id),
        getNotaireReminders(bailId),
      ])
    : [[], [], [], [], { OWNER: { count: 0, lastAt: null }, TENANT: { count: 0, lastAt: null } }];

  return (
    <>
      <div className="mx-auto w-full max-w-[1180px] px-4 pt-4 sm:px-6 lg:pt-5">
        <Link
          href="/notaire/dossiers"
          className="-ml-2 inline-flex h-9 items-center gap-1 rounded-md px-2 text-[14px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ChevronLeft className="size-4" />
          Dossiers
        </Link>
      </div>
      <NotaireDossierPanel
        key={view.assignmentId}
        view={view}
        requests={requests}
        reminders={reminders}
        formWaits={formWaits}
        archived={archived}
        journal={journal}
      />
    </>
  );
}
