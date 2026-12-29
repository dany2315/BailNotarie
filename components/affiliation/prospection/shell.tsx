"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSidebar } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { loadProspection, todayTasks, useProspection, useProspectionStatus } from "@/lib/prospection/store";
import { TEAM_NOTIFICATION_EVENT } from "@/components/notifications/team-live";
import { cn } from "@/lib/utils";
import { TOUCH } from "./sheet";
import { HOME, Pill, TRACK, usePill } from "./ui";

const PAGES = [["", "Aujourd'hui"], ["/reponses", "Réponses"], ["/contacts", "Contacts"], ["/campagnes", "Campagnes"], ["/modeles", "Modèles"], ["/reglages", "Réglages"]] as const;

/** Reste en place d'une page à l'autre : l'onglet touché s'allume tout de suite. */
export function ProspectionShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const main = PAGES.some(([path]) => pathname === `${HOME}${path}`);
  const status = useProspectionStatus();
  // Une réponse arrive : la liste se met à jour sans recharger la page.
  React.useEffect(() => {
    const onLive = (e: Event) => { const key = (e as CustomEvent<{ eventKey?: string }>).detail?.eventKey; if (key?.startsWith("PROSPECT_")) void loadProspection(); };
    window.addEventListener(TEAM_NOTIFICATION_EVENT, onLive);
    return () => window.removeEventListener(TEAM_NOTIFICATION_EVENT, onLive);
  }, []);
  return (
    <div data-prospection className={cn("space-y-5", TOUCH)}>
      {main && <Pages pathname={pathname} />}
      {status === "pret" ? children : status === "erreur" ? (
        <div role="alert" className="rounded-xl border bg-card p-8 text-center"><p className="font-semibold">La prospection ne se charge pas</p><p className="mt-1 text-sm text-muted-foreground">Vérifiez votre connexion, puis réessayez.</p><Button className="mt-4 h-11 md:h-10" onClick={() => void loadProspection()}>Réessayer</Button></div>
      ) : (
        <div role="status" className="space-y-5"><span className="sr-only">Chargement de la prospection</span><div className="h-9 w-56 animate-pulse rounded-lg bg-slate-200/70 motion-reduce:animate-none dark:bg-muted" /><div className="h-24 animate-pulse rounded-xl bg-slate-200/70 motion-reduce:animate-none dark:bg-muted" /><div className="h-72 animate-pulse rounded-xl bg-slate-200/70 motion-reduce:animate-none dark:bg-muted" /></div>
      )}
    </div>
  );
}

function Pages({ pathname }: { pathname: string }) {
  const s = useProspection();
  const { state, isMobile } = useSidebar();
  const [asked, setAsked] = React.useState<string | null>(null);
  React.useEffect(() => setAsked(null), [pathname]);
  const current = asked ?? pathname;
  const { ref, box } = usePill<HTMLElement>(current);
  const { replies, meetings, calls, followUps } = todayTasks(s);
  const badges: Record<string, number> = { "": meetings.length + calls.length + followUps.length, "/reponses": replies.length };
  return (
    // Sur ordinateur, ces pages sont dans le menu de gauche.
    <nav ref={ref} aria-label="Pages de la prospection" className={cn(TRACK, "flex justify-between overflow-x-auto [scrollbar-width:none]", state === "expanded" && !isMobile && "md:hidden", "md:w-fit")}>
      <Pill box={box} />
      {PAGES.map(([path, label]) => {
        const href = `${HOME}${path}`;
        const active = href === current;
        return (
          <Link key={path} prefetch href={href} data-active={active} aria-current={href === pathname ? "page" : undefined} onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) setAsked(href); }} className={cn("relative flex min-h-11 flex-auto items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 text-[13px] font-semibold transition-colors md:min-h-10 md:px-3 md:text-sm", active ? "text-foreground" : "text-slate-600 hover:text-foreground dark:text-muted-foreground")}>
            {label}{!!badges[path] && <span className="rounded-full bg-amber-200 px-1.5 text-xs font-medium tabular-nums text-amber-950">{badges[path]}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
