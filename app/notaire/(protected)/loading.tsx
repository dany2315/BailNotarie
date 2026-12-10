/** Tableau de bord en cours de chargement : sa mise en page, en gris, tout de suite. */
export default function NotaireDashboardLoading() {
  return (
    <div aria-busy="true" aria-label="Chargement" className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 py-5 sm:px-6 lg:py-7">
      <div className="flex flex-col gap-2">
        <div className="h-4 w-40 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
        <div className="h-8 w-48 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-[104px] animate-pulse rounded-xl border bg-card motion-reduce:animate-none" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="h-80 animate-pulse rounded-xl border bg-card motion-reduce:animate-none" />
        <div className="h-48 animate-pulse rounded-xl border bg-card motion-reduce:animate-none" />
      </div>
    </div>
  );
}
