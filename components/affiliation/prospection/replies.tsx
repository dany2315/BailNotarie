"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Inbox, Paperclip, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { daysBetween, displayName, fold, longDate, searchText, underName, useProspection, type Prospect } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Conversation, hasTalk, hour, lastTime, subjectOf, talkOf } from "./conversation";
import { Avatar, FULL, Head, useFullScreen, useNarrow } from "./talk";
import { HOME, Tabs, TALK } from "./ui";

/* La messagerie de la prospection : tout ce qu'on s'est dit, par e-mail, WhatsApp ou téléphone. Ordinateur : la liste à gauche, la conversation à droite.
   Téléphone : la conversation prend tout l'écran, comme dans une messagerie. Le retour ramène à la liste, au même endroit. */

const when = (p: Prospect, today: string) => { const e = talkOf(p)[0]; if (!e) return ""; const n = daysBetween(e.at, today); return n === 0 ? (e.time ? hour(e.time) : "Aujourd'hui") : n === 1 ? `Hier${e.time ? ` ${hour(e.time)}` : ""}` : longDate(e.at); };

type Box = "faire" | "toutes";
const SHOWN = 40;
export function Messages() {
  const s = useProspection();
  const params = useSearchParams();
  const mobile = useNarrow();
  const asked = params?.get("avec") ?? null;
  const [box, setBox] = React.useState<Box | null>(null);
  const [query, setQuery] = React.useState("");
  const all = React.useMemo(() => s.prospects.filter(hasTalk).sort((a, b) => lastTime(b).localeCompare(lastTime(a))), [s.prospects]);
  const waiting = all.filter((p) => p.waiting);
  // Rien à traiter : on montre tout, plutôt qu'une liste vide.
  const current: Box = box ?? (waiting.length ? "faire" : "toutes");
  const q = fold(query);
  // Une conversation tout juste traitée reste dans la liste tant qu'elle est ouverte.
  const shown = all.filter((p) => (current === "toutes" || p.waiting || p.id === asked) && (!q || searchText(p).text.includes(q)));
  const [count, setCount] = React.useState(SHOWN);
  const open = s.prospects.find((p) => p.id === asked) ?? null;
  const pick = (id: string | null) => {
    const url = id ? `${TALK}?avec=${encodeURIComponent(id)}` : TALK;
    // Sur téléphone, le bouton retour ramène à la liste. Sur ordinateur, on passe de l'une à l'autre sans empiler.
    if (mobile && id) window.history.pushState({ fil: true }, "", url); else window.history.replaceState(null, "", url);
  };
  const frame = useFullScreen(mobile && !!open);
  const back = () => { if (window.history.state?.fil) window.history.back(); else pick(null); };
  // Ordinateur : la première conversation s'ouvre d'elle-même.
  const first = shown[0]?.id;
  React.useEffect(() => { if (!asked && first && window.matchMedia("(min-width: 1024px)").matches) window.history.replaceState(null, "", `${TALK}?avec=${encodeURIComponent(first)}`); }, [asked, first]);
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
      <p className="mt-4 text-lg font-semibold">Aucune conversation pour l&apos;instant</p>
      <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">Vos e-mails, vos appels et les réponses s&apos;afficheront ici. Dès qu&apos;une personne répond, ses relances s&apos;arrêtent.</p>
      <Link href={`${HOME}/reglages`} className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">Vérifier la réception</Link>
    </div>
  );

  return (
    <div className="relative overflow-hidden rounded-2xl border bg-card lg:grid lg:h-[calc(100dvh-17.5rem)] lg:min-h-[32rem] lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div inert={mobile && !!open} className="flex min-h-0 flex-col lg:border-r">
        <div className="space-y-2.5 border-b p-3">
          <Tabs label="Conversations affichées" value={current} onChange={(v) => { setBox(v); setCount(SHOWN); }} items={[["faire", "À traiter", waiting.length, true], ["toutes", "Tous"]]} className="w-full [&>button]:flex-1 [&>button]:justify-center" />
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input type="search" aria-label="Chercher une conversation" placeholder="Chercher" value={query} onChange={(e) => setQuery(e.target.value)} className="h-10 rounded-xl border-0 bg-slate-100 pl-9 shadow-none dark:bg-muted" /></div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain lg:p-1.5" onKeyDown={move}>
          {shown.slice(0, count).map((p) => <Row key={p.id} p={p} today={s.day} active={p.id === asked} onPick={() => pick(p.id)} />)}
          {shown.length > count && <li className="p-2"><Button variant="ghost" className="h-11 w-full text-primary" onClick={() => setCount(count + SHOWN)}>Voir la suite</Button></li>}
          {!shown.length && <li className="px-6 py-12 text-center text-sm text-muted-foreground">{q ? "Aucune conversation à ce nom." : "Tout est traité."}</li>}
        </ul>
      </div>
      {open ? (
        <section key={mobile ? open.id : "fil"} aria-label={`Conversation avec ${displayName(open)}`} style={frame} className={cn("flex min-h-0 min-w-0 flex-col", FULL)}>
          <Head p={open} onBack={back} />
          <Conversation p={open} className="flex-1" autoFocus={!mobile} />
        </section>
      ) : <div className="hidden items-center justify-center text-sm text-muted-foreground lg:flex">Choisissez une conversation.</div>}
    </div>
  );
}

function Row({ p, today, active, onPick }: { p: Prospect; today: string; active: boolean; onPick: () => void }) {
  const last = talkOf(p)[0];
  const mine = last.kind === "email" || last.kind === "whatsapp";
  // Un e-mail se reconnaît à son objet : son début est souvent « Bonjour, ».
  const text = last.kind === "absence" ? "Réponse automatique" : (last.kind === "email" && subjectOf(last)) || (last.kind === "reponse" || last.kind === "whatsapp" ? last.text : "") || (last.mail?.files ? "Pièce jointe" : last.title);
  return (
    <li>
      <button id={`fil-ligne-${p.id}`} type="button" aria-current={active || undefined} onClick={onPick} className={cn("relative flex w-full items-start gap-3 px-3 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-lg:border-b max-lg:active:!scale-100 max-lg:active:bg-muted lg:rounded-xl", active ? "lg:bg-primary/[0.09]" : "lg:hover:bg-muted")}>
        <span className="relative"><Avatar p={p} />{p.waiting && <span className="absolute -left-0.5 -top-0.5 size-3.5 rounded-full border-2 border-card bg-primary"><span className="sr-only">À traiter</span></span>}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2"><span className={cn("truncate text-[15px]", p.waiting ? "font-semibold" : "font-medium")}>{displayName(p)}</span><span className={cn("shrink-0 text-xs", p.waiting ? "font-semibold text-primary" : "text-muted-foreground")}>{when(p, today)}</span></span>
          {underName(p) && <span className="block truncate text-[13px] text-muted-foreground">{underName(p)}</span>}
          <span className={cn("mt-0.5 line-clamp-2 break-words text-sm leading-snug", p.waiting ? "text-foreground" : "text-muted-foreground")}>{!!last.mail?.files && <Paperclip className="mr-1 inline size-3.5" />}{mine && "Vous : "}{text}</span>
        </span>
      </button>
    </li>
  );
}
