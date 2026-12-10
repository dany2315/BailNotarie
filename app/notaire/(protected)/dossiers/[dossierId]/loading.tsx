/** Dossier en cours de chargement : sa mise en page, en gris, tout de suite (le lien « Dossiers » reste utilisable). */
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

const bar = "animate-pulse rounded bg-slate-200 motion-reduce:animate-none";

export default function NotaireDossierLoading() {
  return (
    <div aria-busy="true" aria-label="Chargement du dossier" className="mx-auto flex w-full max-w-[1180px] flex-col gap-5 px-4 pb-8 pt-4 sm:px-6 lg:pt-5">
      <Link
        href="/notaire/dossiers"
        className="-ml-2 inline-flex h-9 w-fit items-center gap-1 rounded-md px-2 text-[14px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Dossiers
      </Link>
      <div className="flex flex-col gap-4 rounded-2xl border bg-background p-5 sm:p-6">
        <div className={`${bar} h-3 w-32`} />
        <div className={`${bar} h-7 w-3/4 sm:w-1/2`} />
        <div className={`${bar} h-4 w-2/3 sm:w-1/3`} />
        <div className={`${bar} h-10 w-56`} />
        <div className="flex gap-2 border-t pt-4">
          <div className={`${bar} h-10 w-32`} />
          <div className={`${bar} h-10 w-32`} />
          <div className={`${bar} h-10 w-28`} />
        </div>
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="h-96 animate-pulse rounded-2xl border bg-card motion-reduce:animate-none" />
        <div className="h-64 animate-pulse rounded-2xl border bg-card motion-reduce:animate-none" />
      </div>
    </div>
  );
}
