/** S'affiche dès qu'on touche une section du menu, le temps que la page arrive. */
export default function Loading() {
  const block = "animate-pulse rounded-xl bg-slate-200/70 motion-reduce:animate-none dark:bg-muted";
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Chargement de la page</span>
      <div className={`${block} h-9 w-56`} />
      <div className={`${block} h-24`} />
      <div className={`${block} h-72`} />
    </div>
  );
}
