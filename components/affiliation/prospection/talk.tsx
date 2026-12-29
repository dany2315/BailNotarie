"use client";

import * as React from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, Phone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { contactName, displayName, underName, type Prospect } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { CallSheet, type Queue } from "./call-sheet";
import { Conversation } from "./conversation";
import { TOUCH } from "./sheet";
import { ficheHref, StatusPill } from "./ui";

/* La conversation avec une personne : le même écran dans la messagerie, depuis sa fiche et depuis Aujourd'hui. */

const initials = (p: Prospect) => (p.societe ? p.societe.split(/\s+/).filter((w) => /^\p{Lu}/u.test(w)).map((w) => w[0]).slice(0, 2).join("") || p.societe.slice(0, 2) : p.prenom && p.nom ? p.prenom[0] + p.nom[0] : (contactName(p) || p.email || "?").slice(0, 2)).toUpperCase();
export function Avatar({ p, className }: { p: Prospect; className?: string }) {
  return <span aria-hidden className={cn("flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary", className)}>{initials(p)}</span>;
}

/** Même seuil que la mise en page : en dessous, une seule colonne. */
export function useNarrow() {
  return React.useSyncExternalStore((tell) => { const q = window.matchMedia("(max-width: 1023px)"); q.addEventListener("change", tell); return () => q.removeEventListener("change", tell); }, () => window.matchMedia("(max-width: 1023px)").matches, () => false);
}

/** Téléphone : la conversation suit la place laissée par le clavier, et la page derrière ne défile plus. */
export function useFullScreen(on: boolean): React.CSSProperties | undefined {
  const [frame, setFrame] = React.useState<React.CSSProperties>();
  React.useEffect(() => {
    if (!on) return setFrame(undefined);
    const view = window.visualViewport;
    const fit = () => view && setFrame({ height: view.height, top: view.offsetTop });
    fit();
    view?.addEventListener("resize", fit);
    view?.addEventListener("scroll", fit);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { view?.removeEventListener("resize", fit); view?.removeEventListener("scroll", fit); document.body.style.overflow = before; };
  }, [on]);
  return frame;
}
/** Plein écran sur téléphone : elle arrive par la droite, comme dans une messagerie. */
export const FULL = "max-lg:fixed max-lg:inset-x-0 max-lg:top-0 max-lg:z-50 max-lg:h-dvh max-lg:bg-card max-lg:motion-safe:animate-in max-lg:motion-safe:slide-in-from-right-1/3 max-lg:motion-safe:fade-in max-lg:motion-safe:duration-300 max-lg:motion-safe:ease-[cubic-bezier(0.32,0.72,0,1)]";

export function Head({ p, onBack, backLabel = "Toutes les conversations", closing }: { p: Prospect; onBack: () => void; backLabel?: string; closing?: boolean }) {
  const [calling, setCalling] = React.useState(false);
  return (
    <header className="flex items-center gap-2.5 border-b px-2 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:px-4">
      <button type="button" onClick={onBack} aria-label={backLabel} className="flex size-11 shrink-0 items-center justify-center rounded-full text-primary lg:hidden"><ChevronLeft className="size-6" /></button>
      <Link href={ficheHref(p.id)} onClick={closing ? onBack : undefined} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Avatar p={p} className="size-10 max-[360px]:hidden" />
        <span className="min-w-0"><span className="block truncate font-semibold leading-tight">{displayName(p)}</span><span className="block truncate text-[13px] text-muted-foreground">{underName(p) ? `${underName(p)}, voir la fiche` : "Voir la fiche"}</span></span>
      </Link>
      <span className="max-sm:hidden"><StatusPill status={p.status} /></span>
      {p.telephone && !p.optedOut && p.status !== "stop" && <Button type="button" variant="outline" onClick={() => setCalling(true)} aria-label={`Appeler ${displayName(p)}`} className="h-11 shrink-0 gap-2 px-3 md:h-10"><Phone className="size-4" />Appeler</Button>}
      {closing && <button type="button" onClick={onBack} aria-label="Fermer" className="hidden size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted lg:flex"><X className="size-5" /></button>}
      <CallSheet p={p} open={calling} onClose={() => setCalling(false)} />
    </header>
  );
}

/** La conversation par-dessus la page : on la referme, et on retrouve sa place. */
export function TalkPanel({ p, open, onClose, queue }: { p: Prospect; open: boolean; onClose: () => void; queue?: Queue }) {
  const mobile = useNarrow();
  const frame = useFullScreen(mobile && open);
  // Une réponse traitée fait passer à la suite, le temps de la voir partir.
  const waiting = React.useRef("");
  const next = React.useRef(queue?.next);
  next.current = queue?.next;
  React.useEffect(() => {
    if (!open) { waiting.current = ""; return; }
    if (p.waiting) { waiting.current = p.id; return; }
    if (waiting.current !== p.id || !next.current) return;
    waiting.current = "";
    const t = setTimeout(() => next.current?.(), 700);
    return () => clearTimeout(t);
  }, [open, p.id, p.waiting]);
  return (
    <Dialog.Root open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 motion-safe:animate-in motion-safe:fade-in max-lg:hidden" />
        <Dialog.Content aria-describedby={undefined} style={frame} onOpenAutoFocus={(e) => { if (mobile) e.preventDefault(); }} className={cn("flex min-w-0 flex-col outline-none", FULL, TOUCH, "lg:fixed lg:left-1/2 lg:top-1/2 lg:z-50 lg:h-[min(46rem,88dvh)] lg:w-[min(44rem,92vw)] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:overflow-hidden lg:rounded-2xl lg:border lg:bg-card lg:shadow-2xl")}>
          <Dialog.Title className="sr-only">Conversation avec {displayName(p)}</Dialog.Title>
          <Head p={p} onBack={onClose} backLabel="Retour" closing />
          {!!queue?.left && <div className="flex min-h-11 items-center justify-between gap-3 border-b bg-muted/60 px-4 text-sm"><span>Encore {queue.left} après</span><button type="button" onClick={queue.next} className="min-h-11 font-semibold text-primary hover:underline">Passer</button></div>}
          <Conversation key={p.id} p={p} className="flex-1" autoFocus={!mobile} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
