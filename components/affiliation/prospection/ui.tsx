"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Check, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { STATUS_LABELS, type ProspectStatus } from "@/lib/prospection/store";

export const HOME = "/interface/affiliation/prospection";
/** La messagerie. L'ancienne adresse « /reponses » y mène encore. */
export const TALK = `${HOME}/messagerie`;
export type View = "aujourdhui" | "messagerie" | "contacts" | "campagnes" | "modeles" | "reglages" | "importer" | "nouvelle";
export const ficheHref = (id: string, action?: string) => `${HOME}/contacts/${id}${action ? `?faire=${action}` : ""}`;
export const talkHref = (id: string) => `${TALK}?avec=${encodeURIComponent(id)}`;
export const campaignHref = (id: string) => `${HOME}/campagnes/${id}`;
export const draftHref = (id: string) => `${HOME}/campagnes/nouvelle?brouillon=${id}`;
/** Les personnes choisies dans une page, reprises par la page « Nouvelle campagne ». */
const PICKED = "prospection-choix";
export const keepPicked = (ids: string[] | null) => { try { window.sessionStorage.setItem(PICKED, JSON.stringify(ids)); } catch { /* navigation privée : on choisit à l'étape suivante */ } };
export const readPicked = (): string[] | null => { try { return JSON.parse(window.sessionStorage.getItem(PICKED) ?? "null"); } catch { return null; } };
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

const COLORS: Record<ProspectStatus, string> = {
  a_contacter: "bg-slate-100 text-slate-800",
  contacte: "bg-blue-100 text-blue-900",
  a_rappeler: "bg-violet-100 text-violet-900",
  interesse: "bg-amber-100 text-amber-900",
  inscrit: "bg-green-100 text-green-900",
  pas_interesse: "bg-slate-100 text-slate-600",
  stop: "bg-red-100 text-red-900",
};
export function StatusPill({ status }: { status: ProspectStatus }) {
  return <span className={cn("inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-md px-2 text-xs font-semibold", COLORS[status])}>{STATUS_LABELS[status]}</span>;
}

export function BackLink({ href = HOME, onClick, children }: { href?: string; onClick?: () => void; children: React.ReactNode }) {
  const cls = "inline-flex min-h-11 md:min-h-10 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline";
  const inside = <><ArrowLeft className="size-4" />{children}</>;
  return onClick ? <button type="button" onClick={onClick} className={cls}>{inside}</button> : <Link href={href} className={cls}>{inside}</Link>;
}

/** Ce qu'on règle une fois, à l'écart du travail de tous les jours. */
export function SettingsMenu() {
  return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Modèles et réglages" title="Modèles et réglages" className="size-11 shrink-0 text-muted-foreground"><SlidersHorizontal className="size-5" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="[&_[role=menuitem]]:min-h-11"><DropdownMenuItem asChild><Link href={`${HOME}/modeles`}>Modèles de messages</Link></DropdownMenuItem><DropdownMenuItem asChild><Link href={`${HOME}/reglages`}>Réglages</Link></DropdownMenuItem></DropdownMenuContent>
      </DropdownMenu>
  );
}

/** Rail et curseur des onglets. Le curseur glisse, et repart de là où il est si on change d'avis. */
export const TRACK = "relative gap-0.5 rounded-xl bg-slate-200/70 p-1 dark:bg-muted";
export function usePill<E extends HTMLElement>(value: string) {
  const ref = React.useRef<E>(null);
  const [box, setBox] = React.useState<{ x: number; w: number; moved: boolean } | null>(null);
  React.useEffect(() => {
    const row = ref.current;
    if (!row) return;
    const measure = () => {
      const el = row.querySelector<HTMLElement>('[data-active="true"]');
      if (el?.offsetWidth) setBox((old) => (old && old.x === el.offsetLeft && old.w === el.offsetWidth ? old : { x: el.offsetLeft, w: el.offsetWidth, moved: !!old }));
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(row);
    Array.from(row.children).forEach((c) => seen.observe(c));
    return () => seen.disconnect();
  }, [value]);
  return { ref, box };
}
export function Pill({ box }: { box: { x: number; w: number; moved: boolean } | null }) {
  return <span aria-hidden className={cn("absolute inset-y-1 left-0 rounded-lg bg-white shadow-sm dark:bg-background", !box && "opacity-0", box?.moved && "transition-[transform,width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none")} style={box ? { width: box.w, transform: `translateX(${box.x}px)` } : undefined} />;
}

/** Onglets : même dessin que ceux de la page Affiliation. */
export function Tabs<T extends string>({ label, value, onChange, items, className }: { label: string; value: T; onChange: (v: T) => void; items: ReadonlyArray<readonly [T, string, (number | string)?, boolean?]>; className?: string }) {
  const { ref, box } = usePill<HTMLDivElement>(value);
  // Sur téléphone, l'onglet choisi reste visible dans la rangée qui défile.
  React.useEffect(() => {
    const row = ref.current;
    const active = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (row && active) row.scrollLeft = active.offsetLeft - 16;
  }, [ref, value]);
  return (
    <div ref={ref} role="tablist" aria-label={label} className={cn(TRACK, "flex w-fit max-w-full overflow-x-auto [scrollbar-width:none]", className)}>
      <Pill box={box} />
      {items.map(([key, text, count, alert]) => (
        <button key={key} type="button" role="tab" aria-selected={value === key} data-active={value === key} onClick={() => onChange(key)} className={cn("relative inline-flex min-h-11 md:min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-colors", value === key ? "text-foreground" : "text-slate-600 hover:text-foreground dark:text-muted-foreground")}>
          {text}
          {count !== undefined && <span className={cn("text-xs font-medium tabular-nums", alert && count ? "rounded-full bg-amber-200 px-1.5 text-amber-950" : "opacity-80")}>{count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Pastille de filtre, comme sur la page Dossiers. */
export function FilterChip({ label, value, options, onChange }: { label: string; value: string | null; options: Array<{ value: string; label: string; count?: number }>; onChange: (value: string | null) => void }) {
  const selected = options.find((o) => o.value === value);
  return (
    <div className={cn("inline-flex h-11 md:h-9 items-center rounded-full border text-[13px] transition-colors", selected ? "border-primary/30 bg-primary/[0.06] text-primary" : "border-dashed border-muted-foreground/35 text-muted-foreground hover:border-muted-foreground/60 hover:text-foreground")}>
      <DropdownMenu>
        <DropdownMenuTrigger className={cn("inline-flex h-full items-center gap-1 rounded-full pl-3 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring", selected ? "pr-1.5" : "pr-2.5")}>
          {selected ? <><span className="text-primary/70">{label} :</span><span className="max-w-40 truncate font-semibold">{selected.label}</span></> : <>{label}<ChevronDown className="size-3.5" /></>}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-80 min-w-48 overflow-y-auto">
          {options.map((o) => (
            <DropdownMenuItem key={o.value} onSelect={() => onChange(o.value === value ? null : o.value)} className="min-h-11 md:min-h-9 gap-2">
              <Check className={cn("size-4", o.value === value ? "opacity-100" : "opacity-0")} />
              <span className="flex-1 truncate">{o.label}</span>
              {o.count !== undefined && <span className="text-xs tabular-nums text-muted-foreground">{o.count}</span>}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {selected && <button type="button" aria-label={`Retirer le filtre ${label}`} onClick={() => onChange(null)} className="mr-0.5 flex size-9 md:mr-1 md:size-7 items-center justify-center rounded-full hover:bg-primary/10"><X className="size-3.5" /></button>}
    </div>
  );
}

/** Étapes d'un parcours : où j'en suis, sur combien. */
export function StepLine({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {steps.map((label, i) => (
        <li key={label} aria-current={i === current ? "step" : undefined} className={cn("flex items-center gap-2", i === current ? "font-semibold text-foreground" : "text-muted-foreground", i !== current && "max-sm:[&>span:last-child]:sr-only")}>
          <span className={cn("flex size-6 items-center justify-center rounded-full text-xs font-semibold", i < current ? "bg-green-600 text-white" : i === current ? "bg-primary text-primary-foreground" : "bg-slate-200 text-slate-700 dark:bg-muted dark:text-foreground")}>{i < current ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}</span>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}

/** Tant que les réglages sont vides, rien ne part : on dit pourquoi, et où aller. */
/** Page dont les boutons restent en bas de l'écran : elle occupe toute la hauteur et reprend la marge basse du cadre. */
export const WITH_ACTIONS = "flex min-h-[calc(100dvh-5.5rem)] flex-col gap-6 -mb-[calc(env(safe-area-inset-bottom)+6rem)] md:-mb-6 md:min-h-[calc(100dvh-6.5rem)]";
/** Les boutons d'une étape, toujours sous le pouce. Le bouton principal prend la place libre sur téléphone. */
export function ActionBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div role="group" aria-label="Actions" className={cn("sticky bottom-0 z-30 -mx-4 mt-auto flex items-center gap-2 border-t bg-background px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3 shadow-[0_-6px_16px_-10px_rgba(15,23,42,0.18)] sm:-mx-6 sm:justify-end sm:px-6 md:pb-3 lg:-mx-8 lg:px-8 max-sm:[&>button:last-child]:flex-1 max-sm:[&>button]:px-3", className)}>{children}</div>;
}

export function SendingOff({ className }: { className?: string }) {
  return <p className={cn("rounded-lg bg-amber-50 p-3 text-sm text-amber-900", className)}>L&apos;envoi d&apos;e-mails n&apos;est pas encore ouvert. Choisissez l&apos;adresse d&apos;envoi et le nombre d&apos;e-mails par jour dans <Link href={`${HOME}/reglages`} className="font-semibold underline">Réglages</Link>.</p>;
}
