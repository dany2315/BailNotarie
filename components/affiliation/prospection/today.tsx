"use client";

import * as React from "react";
import Link from "next/link";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { canSend, contactName, meetingDate, todayTasks, useProspection, type Prospect, type Task } from "@/lib/prospection/store";
import { ProspectActions, type Action } from "./prospect-actions";
import { ficheHref, plural, SendingOff, StatusPill, talkHref } from "./ui";

const ACTIONS = { email: ["Écrire", Mail], whatsapp: ["WhatsApp", MessageCircle], appel: ["Appeler", Phone], ouvrir: ["Ouvrir", null] } as const;
const who = (p: Prospect) => [contactName(p), p.metier, p.ville].filter(Boolean).join(", ");

function Row({ task: { p, why, action }, onAct }: { task: Task; onAct: (id: string, a: Action) => void }) {
  const [label, Icon] = ACTIONS[action];
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><Link href={ficheHref(p.id)} className="font-semibold hover:underline">{p.societe}</Link><StatusPill status={p.status} /></div><p className="text-sm text-muted-foreground">{who(p)}</p><p className="mt-1 text-sm">{why}</p></div>
      {action === "ouvrir" ? <Button asChild variant="outline" className="h-11 md:h-10 shrink-0"><Link href={ficheHref(p.id)}>{label}</Link></Button> : <Button variant="outline" className="h-11 md:h-10 shrink-0 gap-2" onClick={() => onAct(p.id, action)}>{Icon && <Icon className="size-4" />}{label}</Button>}
    </li>
  );
}

/** Une longue journée s'affiche par morceaux : la page reste rapide. */
function Rows({ tasks, onAct }: { tasks: Task[]; onAct: (id: string, a: Action) => void }) {
  const [shown, setShown] = React.useState(20);
  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-xl border bg-card">{tasks.slice(0, shown).map((t) => <Row key={t.p.id} task={t} onAct={onAct} />)}</ul>
      {tasks.length > shown && <Button variant="outline" className="h-11 w-full md:h-10 md:w-auto" onClick={() => setShown(shown + 20)}>Afficher la suite ({tasks.length - shown})</Button>}
    </div>
  );
}

export function Today({ onWrite }: { onWrite: (ids: string[]) => void }) {
  const s = useProspection();
  // Le panneau s'ouvre sur place : on enchaîne les tâches sans changer de page.
  const [target, setTarget] = React.useState<string | null>(null);
  const [action, setAction] = React.useState<Action | null>(null);
  const act = (id: string, a: Action) => { setTarget(id); setAction(a); };
  const person = s.prospects.find((p) => p.id === target);
  // « Passer » : il reste dans la liste, sans revenir tout de suite.
  const [passed, setPassed] = React.useState<string[]>([]);
  const { replies, meetings, soon, calls, followUps, fresh, toCall, autoToday, sentToday } = todayTasks(s);
  const waiting = calls.filter((t) => t.p.id !== target && !passed.includes(t.p.id));
  const queue = calls.some((t) => t.p.id === target) ? { left: waiting.length, next: () => { if (target) setPassed([...passed, target]); if (waiting[0]) act(waiting[0].p.id, "appel"); else setAction(null); } } : undefined;
  const quiet = !replies.length && !meetings.length && !soon.length && !calls.length && !followUps.length && !fresh.length && !toCall.length;
  return (
    <div className="space-y-6">
      {replies.length > 0 && <section className="space-y-3"><h2 className="text-lg font-semibold">Ils ont répondu</h2>
        <ul className="space-y-3">{replies.map(({ p, why }) => <li key={p.id} className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4"><div><Link href={ficheHref(p.id)} className="font-semibold text-slate-950 hover:underline">{p.societe}</Link><p className="text-sm text-slate-700">{who(p)}</p></div><p className="line-clamp-4 whitespace-pre-line break-words text-[15px] leading-relaxed text-slate-900">{why}</p><Button asChild className="h-11 md:h-10"><Link href={talkHref(p.id)}>Lire et répondre</Link></Button></li>)}</ul></section>}
      {meetings.length > 0 && <section className="space-y-3"><h2 className="text-lg font-semibold">Vos rendez-vous</h2><Rows tasks={meetings} onAct={act} /></section>}
      {calls.length > 0 && <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">À appeler</h2>{calls.length > 1 && <Button className="h-11 gap-2 md:h-10" onClick={() => { setPassed([]); act(calls[0].p.id, "appel"); }}><Phone className="size-4" />Commencer les {calls.length} appels</Button>}</div><Rows tasks={calls} onAct={act} /></section>}
      {followUps.length > 0 && <section className="space-y-3"><h2 className="text-lg font-semibold">À relancer</h2><Rows tasks={followUps} onAct={act} /></section>}
      {(fresh.length > 0 || toCall.length > 0) && <section className="space-y-3"><h2 className="text-lg font-semibold">Jamais contactés</h2>
        <ul className="divide-y rounded-xl border bg-card">
          {fresh.length > 0 && <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="font-semibold">{plural(fresh.length, "personne")} avec un e-mail</p><p className="line-clamp-2 text-sm text-muted-foreground">{fresh.slice(0, 5).map((p) => p.societe).join(", ")}{fresh.length > 5 && `, et ${fresh.length - 5} de plus`}</p></div><Button variant="outline" className="h-11 md:h-10 shrink-0 gap-2" onClick={() => onWrite(fresh.map((p) => p.id))}><Mail className="size-4" />Créer une campagne</Button></li>}
          {toCall.slice(0, 10).map((p) => <Row key={p.id} task={{ p, why: "Pas d'e-mail, mais un téléphone.", action: "appel" }} onAct={act} />)}
        </ul>{toCall.length > 10 && <p className="text-sm text-muted-foreground">Et {toCall.length - 10} autres à appeler, dans Contacts.</p>}</section>}
      {soon.length > 0 && <section className="space-y-3"><h2 className="text-lg font-semibold">Prochains rendez-vous</h2>
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">{soon.slice(0, 5).map((p) => <li key={p.id}><Link href={ficheHref(p.id)} className="flex min-h-14 flex-col gap-0.5 px-4 py-3 transition-colors hover:bg-muted/60 active:bg-muted sm:flex-row sm:items-center sm:justify-between sm:gap-4"><span className="min-w-0"><span className="block break-words font-semibold">{p.societe}</span><span className="block text-sm text-muted-foreground">{who(p)}</span></span><span className="shrink-0 text-sm font-medium first-letter:uppercase max-sm:block">{meetingDate(p.relance!, p.heure, s.day)}</span></Link></li>)}</ul>
        {soon.length > 5 && <p className="text-sm text-muted-foreground">{plural(soon.length - 5, "autre")} dans Contacts, statut « À rappeler ».</p>}</section>}
      {quiet && <div className="rounded-xl border bg-card p-8 text-center"><p className="font-semibold">Rien à faire aujourd&apos;hui</p><p className="mt-1 text-sm text-muted-foreground">Importez des contacts pour préparer la suite.</p></div>}
      <p className="text-sm text-muted-foreground">{sentToday + autoToday ? `Envois automatiques aujourd'hui : ${plural(sentToday, "e-mail parti", "e-mails partis")}${autoToday ? `, ${autoToday} en attente` : ""}.` : "Aucun envoi automatique aujourd'hui."}</p>
      {!canSend(s) && s.prospects.length > 0 && <SendingOff />}
      {person && <ProspectActions p={person} action={action} onClose={() => { setAction(null); setPassed([]); }} calls={queue} />}
    </div>
  );
}
