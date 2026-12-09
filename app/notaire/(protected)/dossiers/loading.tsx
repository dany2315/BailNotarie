/** Liste des dossiers en cours de chargement : sa mise en page, en gris, tout de suite. */
export default function NotaireDossiersLoading() {
  return (
    <div aria-busy="true" aria-label="Chargement des dossiers" className="mx-auto flex w-full max-w-[1180px] flex-col gap-5 px-4 py-5 sm:px-6 lg:py-7">
      <div className="flex flex-col gap-2">
        <div className="h-8 w-36 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
        <div className="h-4 w-56 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
      </div>
      <div className="h-11 w-full animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none sm:w-80" />
      <div className="overflow-hidden rounded-xl border bg-card">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2 border-b px-4 py-4 last:border-b-0">
            <div className="h-4 w-2/3 animate-pulse rounded bg-slate-200 motion-reduce:animate-none sm:w-1/3" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-slate-200 motion-reduce:animate-none sm:w-1/4" />
          </div>
        ))}
      </div>
    </div>
  );
}
