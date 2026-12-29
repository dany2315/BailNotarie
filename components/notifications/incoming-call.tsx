"use client";

/** Qui appelle le numéro BailNotarie, en haut de l'écran, partout dans l'interface et pour toute l'équipe. */
import * as React from "react";
import Link from "next/link";
import { Phone, PhoneIncoming, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { currentCall, type LiveCall } from "@/lib/actions/telephony";
import { cn } from "@/lib/utils";
import { TEAM_NOTIFICATION_EVENT } from "./team-live";

export function IncomingCall() {
  const [call, setCall] = React.useState<LiveCall | null>(null);
  const [closed, setClosed] = React.useState("");
  React.useEffect(() => {
    let last = 0;
    const load = async () => {
      const mine = ++last;
      const next = await currentCall().catch(() => null);
      // Deux nouvelles d'affilée : seule la plus récente compte.
      if (mine === last) setCall(next);
    };
    const onLive = (e: Event) => { if ((e as CustomEvent<{ eventKey?: string }>).detail?.eventKey?.startsWith("PROSPECT_CALL:")) void load(); };
    // L'application s'ouvre pendant que ça sonne, souvent depuis l'alerte.
    const onShow = () => { if (document.visibilityState === "visible") void load(); };
    void load();
    window.addEventListener(TEAM_NOTIFICATION_EVENT, onLive);
    document.addEventListener("visibilitychange", onShow);
    return () => { last = -1; window.removeEventListener(TEAM_NOTIFICATION_EVENT, onLive); document.removeEventListener("visibilitychange", onShow); };
  }, []);
  // Personne n'a décroché et la fin n'est pas arrivée : l'écran ne reste pas.
  React.useEffect(() => {
    if (!call || call.answered) return;
    const t = setTimeout(() => setCall(null), 90_000);
    return () => clearTimeout(t);
  }, [call]);

  if (!call || closed === call.id) return null;
  const Icon = call.answered ? Phone : PhoneIncoming;
  return (
    <section role="status" aria-live="assertive" className="fixed inset-x-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-[60] mx-auto max-w-md rounded-2xl bg-slate-950 p-4 text-white shadow-2xl duration-300 ease-out animate-in fade-in slide-in-from-top-4 motion-reduce:slide-in-from-top-0">
      <div className="flex items-start gap-3">
        <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-full bg-green-600", !call.answered && "motion-safe:animate-pulse")}><Icon aria-hidden className="size-5" /></span>
        <div className="min-w-0 flex-1"><p className="text-[13px] text-slate-300">{call.answered ? "Appel en cours" : "Appel entrant"}</p><p className="break-words text-lg font-semibold leading-snug">{call.name ?? "Numéro inconnu"}</p>{call.name && <p className="break-words text-sm text-slate-300">{call.company !== call.name ? call.company : ""}</p>}<p className="text-sm tabular-nums text-slate-300">{call.phone}</p></div>
        <button type="button" aria-label="Masquer" onClick={() => setClosed(call.id)} className="-mr-2 -mt-2 flex size-11 shrink-0 items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 active:bg-white/20"><X className="size-4" /></button>
      </div>
      {call.href && <Button asChild className="mt-3 h-11 w-full bg-white text-slate-950 transition-transform duration-150 hover:bg-slate-100 active:scale-[0.98] motion-reduce:active:scale-100"><Link href={call.answered && call.prospectId ? `${call.href}?faire=appel` : call.href} onClick={() => { if (call.answered) setClosed(call.id); }}>{call.answered && call.prospectId ? "Noter l'appel" : "Voir la fiche"}</Link></Button>}
    </section>
  );
}
