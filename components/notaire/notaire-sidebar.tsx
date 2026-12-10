"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { FileText, LayoutDashboard, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DOSSIER_TAB_STATUSES } from "@/lib/utils/bails-labels";
import type { DossierListItem } from "@/lib/notaire/dossier-list";
import { NOTAIRE_SIDEBAR_COOKIE } from "@/lib/notaire/dossier-links";
import { NotaireAccount } from "./notaire-account";
import { NotificationsDropdown } from "@/components/notifications/notifications-dropdown";
import { cn } from "@/lib/utils";

/**
 * Menus de l'espace notaire, dans l'ordre. Un nouveau menu (abonnement, paramètres…) s'ajoute ici,
 * avec sa page sous app/notaire/(protected)/.
 */
const NOTAIRE_MENU: Array<{
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { href: "/notaire", label: "Tableau de bord", icon: LayoutDashboard },
  { href: "/notaire/dossiers", label: "Dossiers", icon: FileText },
];

interface SidebarProps {
  /** Dossiers confiés : le nombre en cours à côté de « Dossiers », et le titre du dossier ouvert sur téléphone. */
  list: DossierListItem[];
  user: { name: string | null; email: string };
}

const isActive = (href: string, pathname: string | null) =>
  href === "/notaire" ? pathname === "/notaire" : !!pathname?.startsWith(href);

/**
 * Le menu de l'espace notaire : les grandes sections (tableau de bord, dossiers), et le compte en bas.
 * La liste des dossiers a sa propre page (/notaire/dossiers). Sur ordinateur, le menu se replie en une colonne
 * d'icônes (bouton en haut, ou Ctrl+B / ⌘B) pour laisser la place au dossier. Sur téléphone, il s'ouvre par le
 * bouton menu.
 */
export function NotaireSidebar({ defaultCollapsed = false, ...props }: SidebarProps & { defaultCollapsed?: boolean }) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(defaultCollapsed);
  const toggle = React.useCallback(() => {
    setCollapsed((value) => {
      const next = !value;
      document.cookie = `${NOTAIRE_SIDEBAR_COOKIE}=${next ? "replie" : "deplie"}; path=/notaire; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
      return next;
    });
  }, []);
  // Ctrl+B / ⌘B, sauf pendant une saisie (où il peut servir à autre chose).
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "b" || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
      if (!window.matchMedia("(min-width: 1024px)").matches) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
  const pathname = usePathname();
  // Fiche d'un dossier : /notaire/dossiers/<id>
  const openId = pathname?.match(/^\/notaire\/dossiers\/([^/]+)/)?.[1] ?? null;
  const open = openId ? props.list.find((d) => d.id === openId) : undefined;
  const section = NOTAIRE_MENU.find((item) => isActive(item.href, pathname));

  return (
    <>
      <aside
        id="notaire-menu"
        aria-label="Menu de l'espace notaire"
        className={cn(
          "hidden shrink-0 flex-col overflow-hidden border-r bg-background transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex",
          collapsed ? "w-[68px]" : "w-[248px]",
        )}
      >
        <SidebarContent
          {...props}
          collapsed={collapsed}
          bell={<NotificationsDropdown allHref={null} />}
          collapseButton={<CollapseButton collapsed={collapsed} onToggle={toggle} />}
        />
      </aside>

      {/* Téléphone : barre avec le bouton menu et la page ouverte */}
      <div className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-2 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Ouvrir le menu"
          className="flex size-11 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-muted"
        >
          <Menu className="size-5" />
        </button>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-[15px] font-semibold">
            {openId ? open?.owner || "Dossier" : section?.label ?? "Espace notaire"}
          </span>
          {open?.address && <span className="truncate text-[12px] text-muted-foreground">{open.address}</span>}
        </span>
        <div className="ml-auto shrink-0">
          <NotificationsDropdown allHref={null} />
        </div>
      </div>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="flex w-[280px] flex-col gap-0 p-0 sm:max-w-[280px]">
          <SheetHeader className="sr-only">
            <SheetTitle>Menu</SheetTitle>
            <SheetDescription>Tableau de bord et dossiers</SheetDescription>
          </SheetHeader>
          <SidebarContent {...props} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Replier / déplier le menu (ordinateur). */
function CollapseButton({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const label = collapsed ? "Déplier le menu" : "Replier le menu";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onToggle}
          aria-label={label}
          aria-expanded={!collapsed}
          aria-controls="notaire-menu"
          aria-keyshortcuts="Control+B Meta+B"
          className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={6}>
        {label} <span className="opacity-70">· Ctrl+B</span>
      </TooltipContent>
    </Tooltip>
  );
}

/** Le logo de BailNotarie, comme dans l'interface de l'équipe : carré arrondi, lien vers le tableau de bord. */
function Logo({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link
      href="/notaire"
      onClick={onNavigate}
      aria-label="BailNotarie, tableau de bord"
      className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary text-primary-foreground"
    >
      <Image src="/logoAvec.png" alt="" width={100} height={100} className="w-full" />
    </Link>
  );
}

function SidebarContent({
  list,
  user,
  onNavigate,
  bell,
  collapseButton,
  collapsed = false,
}: SidebarProps & {
  onNavigate?: () => void;
  bell?: React.ReactNode;
  collapseButton?: React.ReactNode;
  collapsed?: boolean;
}) {
  const pathname = usePathname();
  const inProgress = list.filter((d) => DOSSIER_TAB_STATUSES.en_cours.includes(d.status)).length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {collapsed ? (
        // Replié : le logo, puis le bouton pour déplier, puis la cloche, l'un sous l'autre.
        <div className="flex flex-col items-center gap-1 pb-3 pt-3">
          <Logo onNavigate={onNavigate} />
          <div className="mt-1 flex flex-col items-center gap-1">
            {collapseButton}
            {bell}
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 pb-3 pl-3 pr-2 pt-3">
          <div className="flex min-w-0 items-center gap-2.5 whitespace-nowrap">
            <Logo onNavigate={onNavigate} />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[15px] font-bold tracking-tight">BailNotarie</p>
              <p className="truncate text-[12px] text-muted-foreground">Espace notaire</p>
            </div>
          </div>
          {(bell || collapseButton) && (
            <div className="flex shrink-0 items-center gap-0.5">
              {bell}
              {collapseButton}
            </div>
          )}
        </div>
      )}

      <nav aria-label="Menu" className={cn("flex flex-1 flex-col gap-0.5", collapsed ? "items-center px-2" : "px-2")}>
        {NOTAIRE_MENU.map((item) => {
          const active = isActive(item.href, pathname);
          const count = item.href === "/notaire/dossiers" && inProgress > 0 ? inProgress : 0;
          const link = (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              aria-label={collapsed ? (count ? `${item.label}, ${count} en cours` : item.label) : undefined}
              className={cn(
                "relative flex h-10 items-center rounded-md text-[14px] font-medium transition-colors",
                collapsed ? "w-10 justify-center" : "gap-2.5 whitespace-nowrap px-3",
                active ? "bg-primary/[0.08] text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <item.icon className="size-4 shrink-0" />
              {!collapsed && item.label}
              {count > 0 &&
                (collapsed ? (
                  <span
                    aria-hidden
                    className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-slate-200 px-1 text-[10.5px] font-semibold tabular-nums text-slate-800"
                  >
                    {count}
                  </span>
                ) : (
                  <span className="ml-auto text-[12px] tabular-nums" aria-label={`${count} en cours`}>
                    {count}
                  </span>
                ))}
            </Link>
          );
          // Replié : le nom de la section en info-bulle, à droite de l'icône.
          return collapsed ? (
            <Tooltip key={item.href}>
              <TooltipTrigger asChild>{link}</TooltipTrigger>
              <TooltipContent side="right" sideOffset={8}>
                {item.label}
                {count > 0 && <span className="opacity-70"> · {count} en cours</span>}
              </TooltipContent>
            </Tooltip>
          ) : (
            link
          );
        })}
      </nav>

      <NotaireAccount userName={user.name} userEmail={user.email} compact={collapsed} />
    </div>
  );
}
