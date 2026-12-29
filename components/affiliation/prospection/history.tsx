"use client";

import * as React from "react";
import { Bot, ChevronDown, Eye, FileInput, Mail, MessageCircle, MessageSquareReply, Phone, PhoneCall, StickyNote, Tag, UserCheck, UserX, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { daysBetween, eventTime, longDate, useProspection, weekDate, type EventKind, type Prospect, type ProspectEvent } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";

/** Une couleur, un sens : bleu, ce que nous envoyons ; violet, le téléphone ; vert, ce qui vient de lui ; gris, le suivi. */
const OURS = "bg-blue-100 text-blue-800";
const PHONE = "bg-violet-100 text-violet-800";
const THEIRS = "bg-green-100 text-green-800";
const QUIET = "bg-slate-100 text-slate-600 dark:bg-muted dark:text-muted-foreground";
const LOOK: Record<EventKind, [LucideIcon, string]> = {
  email: [Mail, OURS], whatsapp: [MessageCircle, OURS], appel: [Phone, PHONE], ligne: [PhoneCall, PHONE],
  reponse: [MessageSquareReply, THEIRS], inscrit: [UserCheck, THEIRS], ouvert: [Eye, THEIRS],
  note: [StickyNote, "bg-amber-100 text-amber-800"], stop: [UserX, "bg-red-100 text-red-800"],
  statut: [Tag, QUIET], absence: [Bot, QUIET], import: [FileInput, QUIET],
};
const FIRST = 12;

const dayTitle = (day: string, today: string) => {
  const n = daysBetween(day, today);
  if (n === 0) return "Aujourd'hui";
  if (n === 1) return "Hier";
  return (day.slice(0, 4) === today.slice(0, 4) ? weekDate(day) : longDate(day)).replace(/^./, (c) => c.toUpperCase());
};

/** Tout ce qui s'est passé avec cette personne, jour par jour, du plus récent au plus ancien. `from` : seulement depuis cet événement. */
export function History({ p, from }: { p: Prospect; from?: string }) {
  const { day: today } = useProspection();
  const [all, setAll] = React.useState(false);
  // Certaines messageries ouvrent les e-mails toutes seules : une ouverture ne dit rien, elle ne s'affiche pas.
  const history = React.useMemo(() => { const end = from ? p.history.findIndex((e) => e.id === from) : -1; return (end < 0 ? p.history : p.history.slice(0, end + 1)).filter((e) => e.kind !== "ouvert"); }, [p.history, from]);
  const shown = all ? history : history.slice(0, FIRST);
  const days: Array<{ day: string; events: ProspectEvent[] }> = [];
  for (const e of shown) {
    const last = days[days.length - 1];
    if (last?.day === e.at) last.events.push(e);
    else days.push({ day: e.at, events: [e] });
  }
  if (!days.length) return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Rien pour l&apos;instant. Vos e-mails, vos appels et ses réponses s&apos;afficheront ici.</p>;
  return (
    <div className="rounded-xl border bg-card px-4 pb-2 pt-4 sm:px-5">
      {days.map(({ day, events }, i) => (
        <section key={`${day}-${i}`} aria-label={dayTitle(day, today)}>
          <h3 className="mb-3 text-[13px] font-semibold text-muted-foreground">{dayTitle(day, today)}</h3>
          <ol>{events.map((e, j) => <Line key={e.id} e={e} last={j === events.length - 1} />)}</ol>
        </section>
      ))}
      {history.length > shown.length && <Button variant="ghost" className="mb-2 h-11 w-full text-primary" onClick={() => setAll(true)}>Voir tout l&apos;historique ({history.length})</Button>}
    </div>
  );
}

function Line({ e, last }: { e: ProspectEvent; last: boolean }) {
  const [Icon, tone] = LOOK[e.kind];
  const [head, ...rest] = e.title.split(" : ");
  const detail = rest.join(" : ");
  const long = (e.kind === "email" || e.kind === "whatsapp") && !!e.text;
  const time = eventTime(e);
  return (
    <li className="relative flex gap-3 pb-5">
      {/* Le fil qui relie les moments d'une même journée. */}
      {!last && <span aria-hidden className="absolute bottom-0 left-4 top-9 w-px -translate-x-1/2 bg-border" />}
      <span aria-hidden className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", tone)}><Icon className="size-4" /></span>
      <div className="min-w-0 flex-1 pt-1 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0 break-words text-[15px] font-semibold leading-snug">{head}</p>
          {time && <time dateTime={e.time} className="shrink-0 whitespace-nowrap text-[13px] tabular-nums text-muted-foreground">{time}</time>}
        </div>
        {detail && <p className="mt-0.5 break-words leading-snug text-muted-foreground first-letter:uppercase">{detail}</p>}
        {long ? (
          <details className="group"><summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium text-primary md:min-h-8 [&::-webkit-details-marker]:hidden">Lire le message<ChevronDown aria-hidden className="size-4 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" /></summary><p className="whitespace-pre-line break-words rounded-lg bg-muted p-3 leading-relaxed">{e.text}</p></details>
        ) : e.more ? <p className="mt-1 text-muted-foreground">Chargement du message…</p>
          : e.text && <p className={cn("mt-2 whitespace-pre-line break-words rounded-lg p-3 leading-relaxed", e.kind === "reponse" ? "bg-green-50 text-green-950" : e.kind === "note" || e.kind === "appel" ? "bg-amber-50 text-amber-950" : "bg-muted")}>{e.text}</p>}
      </div>
    </li>
  );
}
