"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, LayoutDashboard, Menu } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DOSSIER_TAB_STATUSES } from "@/lib/utils/bails-labels";
import type { DossierListItem } from "@/lib/notaire/dossier-list";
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
 * La liste des dossiers a sa propre page (/notaire/dossiers). Sur téléphone, le menu s'ouvre par le bouton menu.
 */
export function NotaireSidebar(props: SidebarProps) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const pathname = usePathname();
  // Fiche d'un dossier : /notaire/dossiers/<id>
  const openId = pathname?.match(/^\/notaire\/dossiers\/([^/]+)/)?.[1] ?? null;
  const open = openId ? props.list.find((d) => d.id === openId) : undefined;
  const section = NOTAIRE_MENU.find((item) => isActive(item.href, pathname));

  return (
    <>
      <aside className="hidden w-[248px] shrink-0 flex-col border-r bg-background lg:flex">
        <SidebarContent {...props} headerAction={<NotificationsDropdown allHref={null} />} />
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

function SidebarContent({
  list,
  user,
  onNavigate,
  headerAction,
}: SidebarProps & { onNavigate?: () => void; headerAction?: React.ReactNode }) {
  const pathname = usePathname();
  const inProgress = list.filter((d) => DOSSIER_TAB_STATUSES.en_cours.includes(d.status)).length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-start justify-between gap-2 px-4 pb-3 pt-4">
        <div>
          <p className="text-[15px] font-bold tracking-tight">BailNotarie</p>
          <p className="text-[12px] text-muted-foreground">Espace notaire</p>
        </div>
        {headerAction}
      </div>

      <nav aria-label="Menu" className="flex flex-1 flex-col gap-0.5 px-2">
        {NOTAIRE_MENU.map((item) => {
          const active = isActive(item.href, pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-2.5 rounded-md px-3 text-[14px] font-medium transition-colors",
                active ? "bg-primary/[0.08] text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <item.icon className="size-4" />
              {item.label}
              {item.href === "/notaire/dossiers" && inProgress > 0 && (
                <span className="ml-auto text-[12px] tabular-nums" aria-label={`${inProgress} en cours`}>
                  {inProgress}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <NotaireAccount userName={user.name} userEmail={user.email} />
    </div>
  );
}
