"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { LayoutDashboard, UserRound, Users, Wallet } from "lucide-react";
import { OwnerTabsBar, OwnerTabsDock, type SpaceTab } from "@/components/client-v2/owner-tabs";
import { ProScene } from "./pro-page";
import { ShareProvider } from "./share-sheet";

const TABS = [
  { key: "dashboard", label: "Accueil", short: "Accueil", href: "/pro/espace", icon: LayoutDashboard },
  { key: "dossiers", label: "Mes propriétaires", short: "Propriétaires", href: "/pro/espace/proprietaires", icon: Users },
  { key: "retraits", label: "Retraits", short: "Retraits", href: "/pro/espace/retraits", icon: Wallet },
  { key: "informations", label: "Profil", short: "Profil", href: "/pro/espace/profil", icon: UserRound },
] as unknown as SpaceTab[];

export function ProShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const active = (TABS.slice(1).find((tab) => pathname.startsWith(tab.href)) ?? TABS[0]).key;
  return (
    <ShareProvider>
      <div className="lp-root relative flex h-full flex-col overflow-hidden">
        <ProScene />
        <main className="relative min-h-0 flex-1 overflow-y-auto pb-[calc(env(safe-area-inset-bottom)+76px)] sm:pb-0">
          <OwnerTabsBar tabs={TABS} active={active} className="[&>[aria-hidden]]:hidden" />
          {children}
        </main>
        <OwnerTabsDock tabs={TABS} active={active} />
      </div>
    </ShareProvider>
  );
}
