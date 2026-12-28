"use client";

import * as React from "react";
import { Search, Send, Users } from "lucide-react";
import { EmptyState, PrimaryAction } from "@/components/client-v2/owner-ui";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useProData } from "@/lib/affiliation/pro-store";
import type { Step } from "@/lib/affiliation/types";
import { ProPage, TILE } from "./pro-page";
import { OwnerRow } from "./owner-row";
import { useShare } from "./share-sheet";

const FILTERS: Array<{ key: string; label: string; steps: Step[] | null }> = [
  { key: "tous", label: "Tous", steps: null },
  { key: "cours", label: "En cours", steps: ["invite", "inscrit", "dossier"] },
  { key: "signes", label: "Signés", steps: ["signe"] },
  { key: "suite", label: "Sans suite", steps: ["sans_suite"] },
];

export function ProOwners() {
  const { owners } = useProData();
  const share = useShare();
  const [filter, setFilter] = React.useState("tous");
  const [search, setSearch] = React.useState("");
  const steps = FILTERS.find((f) => f.key === filter)!.steps;
  const rows = owners.filter((o) => (!steps || steps.includes(o.step)) && `${o.name} ${o.email}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <ProPage title="Mes" accent="propriétaires" subtitle="Chaque bail signé compte, même plusieurs fois avec la même personne.">
      <>
        <div className="mb-6 flex justify-center"><PrimaryAction onClick={() => share()} className="h-14 px-7 text-[16px] max-sm:w-full"><Send className="h-[18px] w-[18px]" />Partager à un propriétaire</PrimaryAction></div>

        {owners.length === 0 ? (
          <div className={TILE}>
            <EmptyState icon={Users} title="Personne pour l'instant" description="Dès qu'un propriétaire ouvre son dossier avec votre lien, vous le suivez ici." action={<PrimaryAction onClick={() => share()} className="mt-1 h-12 px-5">Envoyer mon lien</PrimaryAction>} />
          </div>
        ) : (
          <>
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div role="group" aria-label="Filtrer" className="flex gap-1 rounded-2xl border border-white bg-white/70 p-1 shadow-[0_12px_28px_-18px_rgba(37,72,180,0.45)]">
                {FILTERS.map((f) => (
                  <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)} className={cn("min-h-11 flex-1 whitespace-nowrap rounded-xl px-2 text-[13px] font-semibold transition-colors sm:flex-none sm:px-4", filter === f.key ? "bg-gradient-to-b from-[#5b85f7] to-[#3563e9] text-white" : "text-slate-700 hover:text-slate-900")}>
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="relative sm:w-64">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <Input aria-label="Chercher un propriétaire" placeholder="Chercher un nom" value={search} onChange={(e) => setSearch(e.target.value)} className="h-[52px] rounded-2xl border-white bg-white pl-10 shadow-[0_12px_28px_-18px_rgba(37,72,180,0.45)] text-[16px] sm:text-[14px]" />
              </div>
            </div>
            {rows.length > 0 ? <div className="space-y-2.5">{rows.map((owner) => <OwnerRow key={owner.id} owner={owner} />)}</div> : <div className={TILE}><EmptyState icon={Search} title="Aucun propriétaire trouvé" description="Essayez un autre nom ou un autre filtre." /></div>}
          </>
        )}
        <p className="mt-5 px-1 text-center text-[13.5px] leading-relaxed text-slate-700">
          Vous voyez le nom, l&apos;e-mail et l&apos;étape de chaque propriétaire. Le loyer, l&apos;adresse et les documents restent privés.
        </p>
      </>
    </ProPage>
  );
}
