"use client";

import * as React from "react";
import Link from "next/link";
import { CalendarClock, Check, MessageSquareReply, Phone, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { canSend, displayName, todayTasks, underName, useProspection, type Do, type Task } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { ACTIONS, ProspectActions } from "./prospect-actions";
import { ficheHref, HOME, plural, SendingOff, Tabs } from "./ui";

/* La journée : une seule liste, déjà dans le bon ordre. On commence en haut et on descend. */

type Kind = Task["kind"];
const KINDS: Record<Kind, [string, typeof Phone, string]> = {
  message: ["Messages", MessageSquareReply, "bg-amber-100 text-amber-900"],
  rdv: ["Rendez-vous", CalendarClock, "bg-violet-100 text-violet-900"],
  appel: ["Appels", Phone, "bg-green-100 text-green-900"],
};
const FIRST = 8;
const doOf = (t: Task): Do | null => (t.verb === "repondre" ? "repondre" : t.verb === "appeler" ? "appeler" : t.verb === "ecrire" ? "ecrire" : null);

export function Today() {
  const s = useProspection();
  const { tasks, done, soon, autoToday, sentToday } = todayTasks(s);
  const [kind, setKind] = React.useState<"tout" | Kind>("tout");
  const [all, setAll] = React.useState(false);
  // Le panneau s'ouvre sur place : on enchaîne sans changer de page.
  const [target, setTarget] = React.useState<{ id: string; action: Do } | null>(null);
  const [open, setOpen] = React.useState(false);
  // « Commencer ma journée » : la suite s'ouvre toute seule. « Passer » laisse la personne dans la liste.
  const [run, setRun] = React.useState<{ kind: "tout" | Kind; passed: string[] } | null>(null);
  const start = (t: Task) => { const action = doOf(t); if (action) { setTarget({ id: t.p.id, action }); setOpen(true); } };
  const close = () => { setOpen(false); setRun(null); };
  const person = s.prospects.find((p) => p.id === target?.id);
  const waiting = run ? tasks.filter((t) => (run.kind === "tout" || t.kind === run.kind) && doOf(t) && t.p.id !== target?.id && !run.passed.includes(t.p.id)) : [];
  const queue = run ? { left: waiting.length, next: () => { if (target) setRun({ ...run, passed: [...run.passed, target.id] }); if (waiting[0]) start(waiting[0]); else close(); } } : undefined;

  const count = (k: Kind) => tasks.filter((t) => t.kind === k).length;
  const kinds = (Object.keys(KINDS) as Kind[]).filter(count);
  // Le dernier de sa sorte vient d'être fait : on revient à tout.
  const current = kind !== "tout" && !count(kind) ? "tout" : kind;
  const list = current === "tout" ? tasks : tasks.filter((t) => t.kind === current);
  const shown = all ? list : list.slice(0, FIRST);
  const total = tasks.length + done.length;
  const first = list.find(doOf);
  const fresh = tasks.length ? 0 : s.prospects.filter((p) => p.status === "a_contacter").length;
  return (
    <div className="space-y-5">
      {tasks.length > 0 && <div className="space-y-4 rounded-2xl border bg-card p-4 sm:flex sm:items-center sm:gap-6 sm:space-y-0 sm:p-5">
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-semibold">{done.length ? `${done.length} sur ${total} ${done.length > 1 ? "faites" : "faite"}` : `${plural(total, "chose")} à faire`}</p>
          <div role="progressbar" aria-label="Ma journée" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done.length} className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-muted"><div className="h-full w-full origin-left rounded-full bg-green-600 transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${done.length / total})` }} /></div>
        </div>
        {first && <Button className="h-12 w-full gap-2 text-base sm:w-auto sm:px-6" onClick={() => { setRun({ kind: current, passed: [] }); start(first); }}><Play className="size-4 fill-current" />{done.length ? "Continuer" : "Commencer ma journée"}</Button>}
      </div>}

      {kinds.length > 1 && <Tabs label="Ce qu'il y a à faire" value={current} onChange={(k) => { setKind(k); setAll(false); }} items={[["tout", "Tout", tasks.length], ...kinds.map((k) => [k, KINDS[k][0], count(k)] as const)]} className="max-sm:w-full max-sm:justify-between max-sm:[&>button]:gap-1 max-sm:[&>button]:px-2 max-sm:[&>button]:text-[13px]" />}

      {list.length > 0 ? <ul className="divide-y overflow-hidden rounded-2xl border bg-card">{shown.map((t) => <Row key={t.p.id} task={t} onAct={() => start(t)} />)}
        {list.length > shown.length && <li><button type="button" onClick={() => setAll(true)} className="min-h-12 w-full px-4 text-sm font-semibold text-primary hover:bg-muted/60">Voir {list.length - shown.length > 1 ? `les ${list.length - shown.length} autres` : "la dernière"}</button></li>}</ul>
        : <div className="rounded-2xl border bg-card px-6 py-12 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-green-100 text-green-800"><Check className="size-6" strokeWidth={2.5} /></span>
          <p className="mt-3 text-lg font-semibold">{done.length ? "Tout est fait pour aujourd'hui" : "Rien à faire aujourd'hui"}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{!s.prospects.length ? "Ajoutez des prospects pour commencer." : fresh ? `${plural(fresh, "personne")} ${fresh > 1 ? "n'ont" : "n'a"} encore jamais été ${fresh > 1 ? "contactées" : "contactée"}.` : "Les prochaines étapes arriveront ici toutes seules."}</p>
          {(fresh > 0 || !s.prospects.length) && <Button asChild variant="outline" className="mt-4 h-11"><Link href={`${HOME}/contacts${fresh ? "?etape=a_contacter" : ""}`}>Voir les prospects</Link></Button>}
        </div>}

      <div className="space-y-1 px-1 text-sm text-muted-foreground">
        {soon > 0 && <p><Link href={`${HOME}/contacts?etape=a_rappeler`} className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline md:min-h-0">{plural(soon, "rendez-vous", "rendez-vous")} les prochains jours</Link></p>}
        {sentToday + autoToday > 0 && <p>E-mails automatiques du jour : {[sentToday && plural(sentToday, "parti"), autoToday && `${autoToday} en attente`].filter(Boolean).join(", ")}.</p>}
      </div>

      {done.length > 0 && <details className="group rounded-2xl border bg-card"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 font-semibold [&::-webkit-details-marker]:hidden"><span>Déjà fait</span><span className="text-sm font-medium tabular-nums text-muted-foreground">{done.length}</span></summary>
        <ul className="divide-y border-t">{done.map(({ p, what }) => <li key={p.id}><Link href={ficheHref(p.id)} className="flex min-h-12 items-center gap-3 px-4 py-2.5 text-sm hover:bg-muted/60"><Check aria-hidden className="size-4 shrink-0 text-green-700" strokeWidth={2.5} /><span className="min-w-0 flex-1 break-words font-medium">{displayName(p)}</span><span className="max-w-[45%] text-right text-muted-foreground">{what}</span></Link></li>)}</ul></details>}
      {!canSend(s) && s.prospects.length > 0 && <SendingOff />}
      {person && <ProspectActions p={person} action={open ? target!.action : null} onClose={close} queue={queue} />}
    </div>
  );
}

function Row({ task, onAct }: { task: Task; onAct: () => void }) {
  const { p, why, kind } = task;
  const [, Icon, tone] = KINDS[kind];
  const action = doOf(task);
  const under = underName(p);
  return (
    <li className="relative flex items-center gap-3 p-3.5 transition-colors has-[a:hover]:bg-muted/50 sm:px-4">
      <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-full max-[360px]:hidden", tone)}><Icon className="size-[18px]" /></span>
      <div className="min-w-0 flex-1">
        <Link href={ficheHref(p.id)} className="line-clamp-2 break-words font-semibold leading-snug outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">{displayName(p)}</Link>
        {under && <p className="truncate text-[13px] text-muted-foreground">{under}</p>}
        <p className="mt-0.5 line-clamp-2 break-words text-sm leading-snug">{why}</p>
      </div>
      {action ? <Button variant="outline" aria-label={`${ACTIONS[action][0]} : ${displayName(p)}`} className="relative z-10 h-11 shrink-0 px-3.5 font-semibold text-primary md:h-10" onClick={onAct}>{ACTIONS[action][0]}</Button> : <Button asChild variant="outline" className="relative z-10 h-11 shrink-0 md:h-10"><Link href={ficheHref(p.id)}>Ouvrir</Link></Button>}
    </li>
  );
}
