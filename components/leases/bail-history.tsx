import { loadBailHistory } from "@/lib/bail/history";
import { BailHistoryList } from "@/components/leases/bail-history-list";

/**
 * Section « Historique » de la fiche du bail : fermée, elle dit déjà le dernier événement ; ouverte, tout
 * l'historique (étapes, demandes, relances), du plus récent au plus ancien.
 */
export async function BailHistorySection({ bailId }: { bailId: string }) {
  const events = await loadBailHistory(bailId);
  const latest = events[0];

  return (
    <details id="historique" className="group scroll-mt-64 overflow-hidden rounded-xl border bg-card">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 sm:px-5">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] font-semibold">Historique</span>
          {latest && (
            <span className="truncate text-[13px] text-muted-foreground group-open:hidden">
              {latest.title}
            </span>
          )}
        </span>
        <span className="shrink-0 text-[13px] font-medium text-muted-foreground">
          <span className="group-open:hidden">
            {events.length} événement{events.length > 1 ? "s" : ""}
          </span>
          <span className="hidden group-open:inline">Masquer</span>
        </span>
      </summary>
      <div className="px-4 pb-5 sm:px-5">
        <BailHistoryList events={events} />
      </div>
    </details>
  );
}
