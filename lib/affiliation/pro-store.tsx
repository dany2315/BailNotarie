"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ProData } from "./types";

const Ctx = React.createContext<ProData | null>(null);

/** Données de l'Espace Pro, lues par le serveur puis partagées à tous les écrans. */
export function ProDataProvider({ data, live = false, children }: { data: ProData; live?: boolean; children: React.ReactNode }) {
  const router = useRouter();
  // Au retour sur l'onglet, l'état des dossiers a pu changer.
  React.useEffect(() => {
    if (!live) return;
    let last = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 30_000) return;
      last = Date.now();
      router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [live, router]);
  return <Ctx.Provider value={data}>{children}</Ctx.Provider>;
}

export function useProData(): ProData {
  const data = React.useContext(Ctx);
  if (!data) throw new Error("useProData doit être utilisé dans ProDataProvider");
  return data;
}
