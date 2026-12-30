"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { loadProspection, loadRest, todayTasks, useProspection, useProspectionStatus, useWholeList } from "@/lib/prospection/store";
import { useCalls } from "@/components/notifications/live-call";
import { TEAM_NOTIFICATION_EVENT } from "@/components/notifications/team-live";
import { cn } from "@/lib/utils";
import { TOUCH } from "./sheet";
import { HOME, Pill, TRACK, usePill } from "./ui";

const PAGES = [["", "Aujourd'hui"], ["/messagerie", "Messagerie"], ["/contacts", "Prospects"], ["/campagnes", "Campagnes"]] as const;

/** Un import cherche les doublons, une campagne choisit parmi tout le monde : ces pages attendent la liste entière. */
const WHOLE = ["/importer", "/campagnes/nouvelle"];

/** Reste en place d'une page à l'autre : l'onglet touché s'allume tout de suite. */
export function ProspectionShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const main = PAGES.some(([path]) => pathname === `${HOME}${path}`);
  const loaded = useProspectionStatus();
  const whole = useWholeList();
  const status = loaded === "pret" && WHOLE.some((path) => pathname === `${HOME}${path}`) ? whole : loaded;
  // Une réponse arrive : la liste se met à jour sans recharger la page.
  React.useEffect(() => {
    const onLive = (e: Event) => { const key = (e as CustomEvent<{ eventKey?: string }>).detail?.eventKey; if (key?.startsWith("PROSPECT_")) void loadProspection(); };
    window.addEventListener(TEAM_NOTIFICATION_EVENT, onLive);
    return () => window.removeEventListener(TEAM_NOTIFICATION_EVENT, onLive);
  }, []);
  // L'appel se passe dans une autre application, où la nouvelle de sa fin se perd : l'historique est relu dès que la bannière la connaît.
  const { out } = useCalls();
  const ended = out?.ended ? out.at : null;
  React.useEffect(() => { if (ended) void loadProspection(); }, [ended]);
  return (
    <div data-prospection className={cn("space-y-5", TOUCH)}>
      {main && <Pages pathname={pathname} />}
      {status === "pret" ? children : status === "erreur" ? (
        <div role="alert" className="rounded-xl border bg-card p-8 text-center"><p className="font-semibold">La prospection ne se charge pas</p><p className="mt-1 text-sm text-muted-foreground">Vérifiez votre connexion, puis réessayez.</p><Button className="mt-4 h-11 md:h-10" onClick={() => void (loaded === "pret" ? loadRest() : loadProspection())}>Réessayer</Button></div>
      ) : (
        <Waiting />
      )}
    </div>
  );
}

export const Waiting = () => <div role="status" className="space-y-5"><span className="sr-only">Chargement de la prospection</span><div className="h-9 w-56 animate-pulse rounded-lg bg-slate-200/70 motion-reduce:animate-none dark:bg-muted" /><div className="h-24 animate-pulse rounded-xl bg-slate-200/70 motion-reduce:animate-none dark:bg-muted" /><div className="h-72 animate-pulse rounded-xl bg-slate-200/70 motion-reduce:animate-none dark:bg-muted" /></div>;

function Pages({ pathname }: { pathname: string }) {
  const s = useProspection();
  const [asked, setAsked] = React.useState<string | null>(null);
  React.useEffect(() => setAsked(null), [pathname]);
  const current = asked ?? pathname;
  const { ref, box } = usePill<HTMLElement>(current);
  const { tasks, waiting } = todayTasks(s);
  const badges: Record<string, number> = { "": tasks.length, "/messagerie": waiting };
  return (
    <nav ref={ref} aria-label="Pages de la prospection" className={cn(TRACK, "flex justify-between overflow-x-auto [scrollbar-width:none] md:w-fit")}>
      <Pill box={box} />
      {PAGES.map(([path, label]) => {
        const href = `${HOME}${path}`;
        const active = href === current;
        return (
          <Link key={path} prefetch href={href} data-active={active} aria-current={href === pathname ? "page" : undefined} onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) setAsked(href); }} className={cn("relative flex min-h-11 flex-auto items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1 text-[13px] font-semibold tracking-tight transition-colors md:min-h-10 md:px-4 md:text-sm md:tracking-normal", active ? "text-foreground" : "text-slate-600 hover:text-foreground dark:text-muted-foreground")}>
            {label}{!!badges[path] && <span className="rounded-full bg-amber-200 px-1.5 text-xs font-medium tabular-nums text-amber-950 max-md:absolute max-md:right-0 max-md:top-0 max-md:min-w-4 max-md:px-1 max-md:text-center max-md:text-[11px] max-md:leading-4">{badges[path]}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
