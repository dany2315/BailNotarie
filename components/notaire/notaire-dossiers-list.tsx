"use client";

import * as React from "react";
import Link, { useLinkStatus } from "next/link";
import { ArrowDownUp, ChevronRight, FileText, Loader2, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { DOSSIER_FILTER_TABS, getBailStatusColor, type DossierFilterTab } from "@/lib/utils/bails-labels";
import { DOSSIERS_TAB_COOKIE, dossierHref, dossierStep, tabOf, type DossierStepKey } from "@/lib/notaire/dossier-links";
import type { DossierListItem } from "@/lib/notaire/dossier-list";
import { cn } from "@/lib/utils";

/**
 * Pastille de statut, avec le même sens partout dans l'espace notaire :
 * ambre = à vous de jouer, gris = en attente des clients ou arrêté sans suite, vert = signé, rouge = désistement.
 * Le bleu est réservé aux actions (boutons, liens, élément ouvert).
 */
export const STATUS_DOT: Record<string, string> = {
  READY_FOR_NOTARY: "bg-amber-500",
  CLIENT_CONTACTED: "bg-slate-400",
  PROVISION_RECEIVED: "bg-amber-500",
  SIGNED: "bg-emerald-500",
  DESISTE: "bg-red-500",
  CLASSE_SANS_SUITE: "bg-slate-400",
  TERMINATED: "bg-slate-400",
};

/** Texte comparable : minuscules, sans accents (« Inès » se trouve en tapant « ines »). */
const plain = (text: string | null | undefined) =>
  (text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const dayFr = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" }) : "—";

/**
 * Tous les dossiers confiés au notaire : filtre par statut, recherche (nom ou adresse, tous statuts) et tri
 * par date d'attribution. Le filtre est gardé dans l'adresse (?statut=…) et retenu pour la visite suivante :
 * le retour « Dossiers » d'un dossier ramène au même filtre. Depuis le tableau de bord, une étape (?etape=…)
 * resserre la liste sur un seul statut, jusqu'à ce qu'on la retire.
 */
export function NotaireDossiersList({
  list,
  initialTab,
  initialStep = null,
}: {
  list: DossierListItem[];
  initialTab: DossierFilterTab;
  initialStep?: DossierStepKey | null;
}) {
  const [tab, setTab] = React.useState<DossierFilterTab>(initialTab);
  const [stepKey, setStepKey] = React.useState<DossierStepKey | null>(initialStep);
  const [search, setSearch] = React.useState("");
  const [newestFirst, setNewestFirst] = React.useState(true);
  const step = dossierStep(stepKey);

  const pickTab = (value: DossierFilterTab) => {
    setTab(value);
    setStepKey(null);
    setSearch("");
    const url = new URL(window.location.href);
    url.searchParams.set("statut", value);
    url.searchParams.delete("etape");
    window.history.replaceState(null, "", url);
    document.cookie = `${DOSSIERS_TAB_COOKIE}=${value}; path=/notaire; max-age=${60 * 60 * 24 * 180}; samesite=lax`;
  };

  const counts = Object.fromEntries(
    DOSSIER_FILTER_TABS.map((t) => [t.value, list.filter((d) => tabOf(d.status) === t.value).length]),
  ) as Record<DossierFilterTab, number>;
  const query = plain(search.trim());
  const shown = list
    .filter((d) =>
      query
        ? [d.owner, d.tenant, d.address].some((text) => plain(text).includes(query))
        : step
          ? (step.statuses as readonly string[]).includes(d.status)
          : tabOf(d.status) === tab,
    )
    .sort((a, b) => {
      const diff = (Date.parse(b.assignedAt ?? "") || 0) - (Date.parse(a.assignedAt ?? "") || 0);
      return newestFirst ? diff : -diff;
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        {/* Filtre de la liste : de simples boutons à bascule. */}
        <div role="group" aria-label="Filtrer les dossiers par statut" className="grid grid-cols-3 gap-1 rounded-lg border bg-background p-1 sm:w-auto">
          {DOSSIER_FILTER_TABS.map((t) => {
            const on = !query && !step && tab === t.value;
            return (
              <button
                key={t.value}
                type="button"
                aria-pressed={on}
                onClick={() => pickTab(t.value)}
                className={cn(
                  "flex h-9 items-center justify-center gap-1.5 rounded-md px-3 text-[14px] font-medium transition-colors",
                  on ? "bg-slate-100 text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {t.label}
                <span className="text-[12px] tabular-nums text-muted-foreground">{counts[t.value]}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5 sm:w-[360px]">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && search) {
                  event.preventDefault();
                  setSearch("");
                }
              }}
              placeholder="Nom ou adresse"
              aria-label="Rechercher un dossier dans tous les statuts"
              className={cn("h-10 bg-background pl-9", search && "pr-9")}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Effacer la recherche"
                className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setNewestFirst((value) => !value)}
            title={newestFirst ? "Plus récents d'abord" : "Plus anciens d'abord"}
            aria-label={newestFirst ? "Tri : plus récents d'abord. Passer aux plus anciens d'abord" : "Tri : plus anciens d'abord. Passer aux plus récents d'abord"}
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-md border bg-background px-3 text-[13px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ArrowDownUp className="size-4" />
            {newestFirst ? "Récents" : "Anciens"}
          </button>
        </div>
      </div>

      {query ? (
        <p aria-live="polite" className="px-1 text-[13px] text-muted-foreground">
          {shown.length} résultat{shown.length > 1 ? "s" : ""} dans tous les statuts
        </p>
      ) : (
        step && (
          <div className="flex flex-wrap items-center gap-2 px-1 text-[13px] text-muted-foreground">
            <span aria-live="polite">
              {shown.length} dossier{shown.length > 1 ? "s" : ""} à l&apos;étape
            </span>
            <span className="inline-flex h-8 items-center gap-1 rounded-full border bg-background pl-3 pr-1 font-medium text-foreground">
              {step.label}
              <button
                type="button"
                onClick={() => pickTab(tab)}
                aria-label={`Retirer le filtre « ${step.label} »`}
                className="flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </span>
          </div>
        )
      )}

      <section aria-label="Dossiers" className="overflow-hidden rounded-xl border bg-card">
        {/* En-têtes de colonnes (ordinateur) */}
        <div className="hidden grid-cols-[minmax(0,1fr)_180px_130px_20px] gap-4 border-b bg-muted/40 px-4 py-2.5 text-[12px] font-medium text-muted-foreground md:grid">
          <span>Dossier</span>
          <span>Statut</span>
          <span>Confié le</span>
          <span />
        </div>
        {list.length === 0 ? (
          <Empty title="Aucun dossier pour le moment" text="Les dossiers qui vous sont confiés apparaîtront ici." />
        ) : shown.length === 0 ? (
          <Empty
            title={query ? "Aucun résultat" : step ? "Aucun dossier à cette étape" : "Aucun dossier dans ce statut"}
            text={query ? "Essayez un autre nom, ou une partie de l'adresse." : "Choisissez un autre statut, ou cherchez un nom."}
          />
        ) : (
          <ul className="divide-y">
            {shown.map((d) => (
              <li key={d.id}>
                {/* Lien ordinaire : Cmd/Ctrl-clic ouvre le dossier dans un nouvel onglet. */}
                <Link
                  href={dossierHref(d.id)}
                  className="group grid grid-cols-[minmax(0,1fr)_20px] items-center gap-x-4 gap-y-1 px-4 py-3.5 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none md:grid-cols-[minmax(0,1fr)_180px_130px_20px]"
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-[15px] font-semibold">
                      {d.owner}
                      {d.tenant && <span className="font-normal text-muted-foreground"> → {d.tenant}</span>}
                    </span>
                    <span className="truncate text-[13px] text-muted-foreground">{d.address || "Adresse non renseignée"}</span>
                    {/* Téléphone : statut et date sous l'adresse */}
                    <span className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground md:hidden">
                      <StatusLabel status={d.status} />
                      <span aria-hidden>·</span>
                      <span>confié le {dayFr(d.assignedAt)}</span>
                    </span>
                  </span>
                  <span className="hidden text-[13px] md:block">
                    <StatusLabel status={d.status} />
                  </span>
                  <span className="hidden text-[13px] tabular-nums text-muted-foreground md:block">{dayFr(d.assignedAt)}</span>
                  <RowEnd />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function StatusLabel({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[status] ?? "bg-slate-400")} />
      {getBailStatusColor(status).label}
    </span>
  );
}

/** Chevron, remplacé par un indicateur pendant l'ouverture du dossier. */
function RowEnd() {
  const { pending } = useLinkStatus();
  return pending ? (
    <Loader2 aria-label="Ouverture du dossier" className="size-4 animate-spin text-muted-foreground" />
  ) : (
    <ChevronRight aria-hidden className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <FileText className="size-5" />
      </span>
      <p className="mt-3 text-[15px] font-semibold">{title}</p>
      <p className="mt-1 text-[13px] text-muted-foreground">{text}</p>
    </div>
  );
}
