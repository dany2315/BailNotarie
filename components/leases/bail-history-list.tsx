"use client";

import * as React from "react";
import {
  AlarmClockOff,
  ArrowRight,
  Ban,
  BellRing,
  CheckCheck,
  CircleCheck,
  CircleDot,
  CircleSlash,
  CreditCard,
  FileCheck2,
  FileMinus2,
  FilePlus2,
  FileQuestion,
  FileUp,
  Gavel,
  Inbox,
  Landmark,
  Mail,
  PenLine,
  Pencil,
  Phone,
  Sparkles,
  Undo2,
  UserPlus,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { HistoryCategory, HistoryEvent, HistoryIcon, HistoryTone } from "@/lib/bail/history";

const ICONS: Record<HistoryIcon, LucideIcon> = {
  created: FilePlus2,
  payment: CreditCard,
  tenant: UserPlus,
  form: FileCheck2,
  status: CircleDot,
  back: Undo2,
  notaire: Landmark,
  notify: BellRing,
  signed: PenLine,
  stopped: Ban,
  request: FileQuestion,
  answer: Inbox,
  accepted: CheckCheck,
  cancelled: XCircle,
  email: Mail,
  call: Phone,
  snooze: AlarmClockOff,
  edit: Pencil,
  ai: Sparkles,
  document: FileUp,
  documentRemoved: FileMinus2,
  check: CircleCheck,
  uncheck: CircleSlash,
  decision: Gavel,
};

const TONES: Record<HistoryTone, string> = {
  primary: "bg-primary/10 text-primary",
  green: "bg-green-100 text-green-700",
  amber: "bg-amber-100 text-amber-800",
  sky: "bg-sky-100 text-sky-700",
  violet: "bg-violet-100 text-violet-700",
  slate: "bg-slate-100 text-slate-600",
  red: "bg-red-100 text-red-700",
};

const FILTERS: Array<{ value: "tout" | HistoryCategory; label: string }> = [
  { value: "tout", label: "Tout" },
  { value: "etapes", label: "Étapes" },
  { value: "modifications", label: "Modifications" },
  { value: "pieces", label: "Pièces" },
  { value: "demandes", label: "Demandes" },
  { value: "relances", label: "Relances" },
];

/** Événements montrés d'abord ; le reste derrière « Voir plus ancien ». */
const FIRST_PAGE = 12;
/** Pièces listées sous une demande, ou données modifiées, avant « + N autres ». */
const FIRST_ITEMS = 3;
const FIRST_CHANGES = 4;

/** Fuseau du premier rendu, le même sur le serveur et dans le navigateur ; celui de l'appareil ensuite. */
const FIRST_ZONE = "Europe/Paris";

function dayKey(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("fr-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function dayLabel(date: Date, timeZone: string) {
  const key = dayKey(date, timeZone);
  const now = new Date();
  if (key === dayKey(now, timeZone)) return "Aujourd'hui";
  if (key === dayKey(new Date(+now - 864e5), timeZone)) return "Hier";
  const sameYear = new Intl.DateTimeFormat("fr-FR", { timeZone, year: "numeric" }).format(date) === new Intl.DateTimeFormat("fr-FR", { timeZone, year: "numeric" }).format(now);
  const label = new Intl.DateTimeFormat("fr-FR", { timeZone, weekday: "long", day: "numeric", month: "long", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function timeLabel(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("fr-FR", { timeZone, hour: "2-digit", minute: "2-digit" }).format(date);
}

function zoneLabel(timeZone: string) {
  try {
    return new Intl.DateTimeFormat("fr-FR", { timeZone, timeZoneName: "shortOffset" }).formatToParts(new Date()).find((part) => part.type === "timeZoneName")?.value ?? timeZone;
  } catch {
    return timeZone;
  }
}

/**
 * Historique du dossier, lisible sur téléphone : regroupé par jour, une ligne par événement (quoi, qui, à quelle
 * heure), les changements de statut en pastilles, et un filtre Étapes / Demandes / Relances.
 */
export function BailHistoryList({ events, emptyText }: { events: HistoryEvent[]; emptyText?: string }) {
  const [filter, setFilter] = React.useState<"tout" | HistoryCategory>("tout");
  const [showAll, setShowAll] = React.useState(false);
  const [timeZone, setTimeZone] = React.useState(FIRST_ZONE);
  React.useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) setTimeZone(zone);
  }, []);

  const counts = React.useMemo(() => {
    const result: Record<string, number> = { tout: events.length };
    for (const event of events) result[event.category] = (result[event.category] ?? 0) + 1;
    return result;
  }, [events]);

  if (events.length === 0) {
    return <p className="text-[14px] text-muted-foreground">{emptyText ?? "Rien n'est encore enregistré pour ce dossier."}</p>;
  }

  const filtered = filter === "tout" ? events : events.filter((event) => event.category === filter);
  const visible = showAll ? filtered : filtered.slice(0, FIRST_PAGE);
  const hidden = filtered.length - visible.length;

  // Regroupement par jour, dans l'ordre (du plus récent au plus ancien).
  const days: Array<{ key: string; label: string; events: HistoryEvent[] }> = [];
  for (const event of visible) {
    const date = new Date(event.at);
    const key = dayKey(date, timeZone);
    const last = days[days.length - 1];
    if (last?.key === key) last.events.push(event);
    else days.push({ key, label: dayLabel(date, timeZone), events: [event] });
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Filtres : une ligne qui défile sur téléphone, sans barre de défilement visible. */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Filtrer l'historique">
        {FILTERS.filter((option) => option.value === "tout" || counts[option.value]).map((option) => {
          const active = filter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setFilter(option.value);
                setShowAll(false);
              }}
              className={cn(
                "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-medium transition-colors",
                active ? "border-foreground bg-foreground text-background" : "bg-card hover:bg-muted",
              )}
            >
              {option.label}
              <span className={cn("tabular-nums", active ? "text-background/70" : "text-muted-foreground")}>{counts[option.value] ?? 0}</span>
            </button>
          );
        })}
      </div>

      {timeZone !== FIRST_ZONE && zoneLabel(timeZone) !== zoneLabel(FIRST_ZONE) && (
        <p className="text-[12.5px] text-muted-foreground">Heures affichées à l&apos;heure de votre appareil ({zoneLabel(timeZone)}).</p>
      )}

      <div className="flex flex-col gap-5">
        {days.map((day) => (
          <section key={day.key} className="flex flex-col gap-2.5">
            <h4 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground" suppressHydrationWarning>
              {day.label}
            </h4>
            <ol className="flex flex-col">
              {day.events.map((event, index) => (
                <HistoryRow key={event.id} event={event} time={timeLabel(new Date(event.at), timeZone)} last={index === day.events.length - 1} />
              ))}
            </ol>
          </section>
        ))}
      </div>

      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="h-11 w-full rounded-lg border bg-card text-[14px] font-medium hover:bg-muted sm:w-auto sm:self-start sm:px-4"
        >
          Voir les {hidden} événement{hidden > 1 ? "s" : ""} plus ancien{hidden > 1 ? "s" : ""}
        </button>
      )}
    </div>
  );
}

function HistoryRow({ event, time, last }: { event: HistoryEvent; time: string; last: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [openChanges, setOpenChanges] = React.useState(false);
  const Icon = ICONS[event.icon];
  const items = event.items ?? [];
  const shown = open ? items : items.slice(0, FIRST_ITEMS);
  const changes = event.changes ?? [];
  const shownChanges = openChanges ? changes : changes.slice(0, FIRST_CHANGES);

  return (
    <li className="relative flex gap-3">
      {/* Le fil qui relie les événements d'un même jour. */}
      {!last && <span aria-hidden className="absolute left-4 top-9 bottom-0 w-px -translate-x-1/2 bg-border" />}
      <span aria-hidden className={cn("relative flex size-8 shrink-0 items-center justify-center rounded-full", TONES[event.tone])}>
        <Icon className="size-4" />
      </span>
      <div className={cn("flex min-w-0 flex-1 flex-col gap-1 pt-1", !last && "pb-4")}>
        <p className="text-[14.5px] font-semibold leading-snug">{event.title}</p>
        <p className="text-[12.5px] leading-snug text-muted-foreground" suppressHydrationWarning>
          {time}
          {event.actor ? ` · ${event.actor}` : ""}
          {event.source && <span className="ml-1.5 rounded-full bg-muted px-1.5 py-px text-[11.5px] font-medium text-muted-foreground">{event.source}</span>}
        </p>
        {event.statusChange && (
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12.5px]">
            {event.statusChange.from && (
              <>
                <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">{event.statusChange.from}</span>
                <ArrowRight className="size-3.5 text-muted-foreground" aria-label="vers" />
              </>
            )}
            <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">{event.statusChange.to}</span>
          </p>
        )}
        {event.detail && <p className="text-[13.5px] leading-snug text-foreground/80">{event.detail}</p>}
        {changes.length > 0 && (
          <dl className="mt-0.5 flex flex-col gap-1 text-[13.5px] leading-snug">
            {shownChanges.map((change, index) => (
              <div key={`${change.label}-${index}`} className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
                <dt className="text-muted-foreground">{change.label} :</dt>
                <dd className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 break-words">
                  {change.from !== null && (
                    <>
                      <span className="text-muted-foreground line-through decoration-muted-foreground/60">{change.from}</span>
                      <ArrowRight className="size-3 shrink-0 self-center text-muted-foreground" aria-label="devient" />
                    </>
                  )}
                  {change.to !== null ? <span className="font-medium text-foreground">{change.to}</span> : <span className="italic text-muted-foreground">effacé</span>}
                </dd>
              </div>
            ))}
            {changes.length > FIRST_CHANGES && (
              <div>
                <button type="button" onClick={() => setOpenChanges((value) => !value)} className="text-[13px] font-medium text-primary hover:underline">
                  {openChanges ? "Voir moins" : `+ ${changes.length - FIRST_CHANGES} autre${changes.length - FIRST_CHANGES > 1 ? "s" : ""}`}
                </button>
              </div>
            )}
          </dl>
        )}
        {items.length > 0 && (
          <ul className="mt-0.5 flex flex-col gap-0.5 text-[13.5px] leading-snug text-foreground/80">
            {shown.map((item, index) => (
              <li key={`${item}-${index}`} className="flex gap-1.5">
                <span aria-hidden className="text-muted-foreground">·</span>
                <span className="min-w-0 break-words">{item}</span>
              </li>
            ))}
            {items.length > FIRST_ITEMS && (
              <li>
                <button type="button" onClick={() => setOpen((value) => !value)} className="text-[13px] font-medium text-primary hover:underline">
                  {open ? "Voir moins" : `+ ${items.length - FIRST_ITEMS} autre${items.length - FIRST_ITEMS > 1 ? "s" : ""}`}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    </li>
  );
}
