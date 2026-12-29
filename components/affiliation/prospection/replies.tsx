"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, Inbox, Paperclip, Phone, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { contactName, daysBetween, fold, longDate, useProspection, type Prospect } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { Conversation, hasReply, hour, lastTime, talkOf } from "./conversation";
import { ProspectActions } from "./prospect-actions";
import { ficheHref, HOME, StatusPill, Tabs } from "./ui";

/* La boîte de réception de la prospection. Ordinateur : la liste à gauche, la conversation à droite.
   Téléphone : la conversation prend tout l'écran, comme dans une messagerie. Le retour ramène à la liste, au même endroit. */

const initials = (p: Prospect) => (p.prenom && p.nom ? p.prenom[0] + p.nom[0] : (contactName(p) || p.societe).slice(0, 2)).toUpperCase();
export function Avatar({ p, className }: { p: Prospect; className?: string }) {
  return <span aria-hidden className={cn("flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary", className)}>{initials(p)}</span>;
}
const when = (p: Prospect, today: string) => { const e = talkOf(p)[0]; if (!e) return ""; const n = daysBetween(e.at, today); return n === 0 ? (e.time ? hour(e.time) : "Aujourd'hui") : n === 1 ? `Hier${e.time ? ` ${hour(e.time)}` : ""}` : longDate(e.at); };

type Box = "faire" | "toutes";
export function Replies() {
  const s = useProspection();
  const params = useSearchParams();
  const mobile = useNarrow();
  const asked = params?.get("avec") ?? null;
  const [box, setBox] = React.useState<Box | null>(null);
  const [query, setQuery] = React.useState("");
  const all = React.useMemo(() => s.prospects.filter(hasReply).sort((a, b) => lastTime(b).localeCompare(lastTime(a))), [s.prospects]);
  const waiting = all.filter((p) => p.waiting);
  // Rien à traiter : on montre tout, plutôt qu'une liste vide.
  const current: Box = box ?? (waiting.length ? "faire" : "toutes");
  const q = fold(query);
  // Une conversation tout juste traitée reste dans la liste tant qu'elle est ouverte.
  const shown = all.filter((p) => (current === "toutes" || p.waiting || p.id === asked) && (!q || fold(`${contactName(p)} ${p.societe} ${p.email} ${p.ville}`).includes(q)));
  const open = s.prospects.find((p) => p.id === asked) ?? null;
  const pick = (id: string | null) => {
    const url = id ? `${HOME}/reponses?avec=${encodeURIComponent(id)}` : `${HOME}/reponses`;
    // Sur téléphone, le bouton retour ramène à la liste. Sur ordinateur, on passe de l'une à l'autre sans empiler.
    if (mobile && id) window.history.pushState({ fil: true }, "", url); else window.history.replaceState(null, "", url);
  };
  const frame = useFullScreen(mobile && !!open);
  const back = () => { if (window.history.state?.fil) window.history.back(); else pick(null); };
  // Ordinateur : la première conversation s'ouvre d'elle-même.
  const first = shown[0]?.id;
  React.useEffect(() => { if (!asked && first && window.matchMedia("(min-width: 1024px)").matches) window.history.replaceState(null, "", `${HOME}/reponses?avec=${encodeURIComponent(first)}`); }, [asked, first]);
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const at = shown.findIndex((p) => p.id === asked);
    const next = shown[Math.min(shown.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) { pick(next.id); document.getElementById(`fil-ligne-${next.id}`)?.focus(); }
  };

  if (!all.length && !open) return (
    <div className="flex flex-col items-center rounded-2xl border bg-card px-6 py-16 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary"><Inbox className="size-7" /></span>
      <p className="mt-4 text-lg font-semibold">Pas encore de réponse</p>
      <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">Quand un professionnel répond à votre e-mail, son message arrive ici et ses relances s&apos;arrêtent.</p>
      <Link href={`${HOME}/reglages`} className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">Vérifier la réception</Link>
    </div>
  );

  return (
    <div className="relative overflow-hidden rounded-2xl border bg-card lg:grid lg:h-[calc(100dvh-15rem)] lg:min-h-[32rem] lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div inert={mobile && !!open} className="flex min-h-0 flex-col lg:border-r">
        <div className="space-y-2.5 border-b p-3">
          <Tabs label="Réponses affichées" value={current} onChange={setBox} items={[["faire", "À traiter", waiting.length, true], ["toutes", "Toutes", all.length]]} className="w-full [&>button]:flex-1 [&>button]:justify-center" />
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input type="search" aria-label="Chercher une conversation" placeholder="Chercher" value={query} onChange={(e) => setQuery(e.target.value)} className="h-10 rounded-xl border-0 bg-slate-100 pl-9 shadow-none dark:bg-muted" /></div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain lg:p-1.5" onKeyDown={move}>
          {shown.map((p) => <Row key={p.id} p={p} today={s.day} active={p.id === asked} onPick={() => pick(p.id)} />)}
          {!shown.length && <li className="px-6 py-12 text-center text-sm text-muted-foreground">{q ? "Aucune conversation à ce nom." : "Tout est traité."}</li>}
        </ul>
      </div>
      {open ? (
        <section key={mobile ? open.id : "fil"} aria-label={`Conversation avec ${contactName(open) || open.societe}`} style={frame} className="flex min-h-0 min-w-0 flex-col max-lg:fixed max-lg:inset-x-0 max-lg:top-0 max-lg:z-50 max-lg:h-dvh max-lg:bg-card max-lg:motion-safe:animate-in max-lg:motion-safe:slide-in-from-right-1/3 max-lg:motion-safe:fade-in max-lg:motion-safe:duration-300 max-lg:motion-safe:ease-[cubic-bezier(0.32,0.72,0,1)]">
          <Head p={open} onBack={back} />
          <Conversation p={open} className="flex-1" autoFocus={!mobile} />
        </section>
      ) : <div className="hidden items-center justify-center text-sm text-muted-foreground lg:flex">Choisissez une conversation.</div>}
    </div>
  );
}

/** Même seuil que la mise en page : en dessous, une seule colonne. */
function useNarrow() {
  return React.useSyncExternalStore((tell) => { const q = window.matchMedia("(max-width: 1023px)"); q.addEventListener("change", tell); return () => q.removeEventListener("change", tell); }, () => window.matchMedia("(max-width: 1023px)").matches, () => false);
}

/** Téléphone : la conversation suit la place laissée par le clavier, et la page derrière ne défile plus. */
function useFullScreen(on: boolean): React.CSSProperties | undefined {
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

function Row({ p, today, active, onPick }: { p: Prospect; today: string; active: boolean; onPick: () => void }) {
  const last = talkOf(p)[0];
  const mine = last.kind === "email" || last.kind === "whatsapp";
  const text = last.kind === "absence" ? "Réponse automatique" : last.text || (last.mail?.files ? "Pièce jointe" : last.title);
  return (
    <li>
      <button id={`fil-ligne-${p.id}`} type="button" aria-current={active || undefined} onClick={onPick} className={cn("relative flex w-full items-start gap-3 px-3 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-lg:border-b max-lg:active:!scale-100 max-lg:active:bg-muted lg:rounded-xl", active ? "lg:bg-primary/[0.09]" : "lg:hover:bg-muted")}>
        <span className="relative"><Avatar p={p} />{p.waiting && <span className="absolute -left-0.5 -top-0.5 size-3.5 rounded-full border-2 border-card bg-primary"><span className="sr-only">À traiter</span></span>}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2"><span className={cn("truncate text-[15px]", p.waiting ? "font-semibold" : "font-medium")}>{contactName(p) || p.societe}</span><span className={cn("shrink-0 text-xs", p.waiting ? "font-semibold text-primary" : "text-muted-foreground")}>{when(p, today)}</span></span>
          {contactName(p) && <span className="block truncate text-[13px] text-muted-foreground">{p.societe}</span>}
          <span className={cn("mt-0.5 line-clamp-2 break-words text-sm leading-snug", p.waiting ? "text-foreground" : "text-muted-foreground")}>{!!last.mail?.files && <Paperclip className="mr-1 inline size-3.5" />}{mine && "Vous : "}{text}</span>
        </span>
      </button>
    </li>
  );
}

function Head({ p, onBack }: { p: Prospect; onBack: () => void }) {
  const [calling, setCalling] = React.useState(false);
  return (
    <header className="flex items-center gap-2.5 border-b px-2 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:px-4">
      <button type="button" onClick={onBack} aria-label="Toutes les réponses" className="flex size-11 shrink-0 items-center justify-center rounded-full text-primary lg:hidden"><ChevronLeft className="size-6" /></button>
      <Link href={ficheHref(p.id)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Avatar p={p} className="size-10" />
        <span className="min-w-0"><span className="block truncate font-semibold leading-tight">{contactName(p) || p.societe}</span><span className="block truncate text-[13px] text-muted-foreground">{[contactName(p) && p.societe, p.ville].filter(Boolean).join(", ") || p.email}</span></span>
      </Link>
      <span className="max-sm:hidden"><StatusPill status={p.status} /></span>
      {p.telephone && !p.optedOut && <button type="button" onClick={() => setCalling(true)} aria-label={`Appeler ${contactName(p) || p.societe}`} title={p.telephone} className="flex size-11 shrink-0 items-center justify-center rounded-full text-primary hover:bg-primary/10"><Phone className="size-5" /></button>}
      <ProspectActions p={p} action={calling ? "appel" : null} onClose={() => setCalling(false)} />
    </header>
  );
}
