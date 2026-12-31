"use client";

import * as React from "react";
import Link from "next/link";
import { Check, Mail, Phone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { canEditMessage, departures, displayName, editCampaignMessage, eventDate, expectedDate, fill, isCall, loadTexts, longDate, memo, SAMPLE, situation, stepName, useProspection, type Campaign, type Prospect, type ProspectionState, type Recipient, type Step, underName } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { draftError, MessageEditor, PreviewCard, useEmailHtml, type Draft } from "./message-editor";
import { History } from "./history";
import { Sheet, SheetFooter } from "./sheet";
import { ficheHref, plural, StatusPill, Tabs } from "./ui";

/** Largeur d'un téléphone : le texte reste lisible une fois réduit. */
const PAGE = 420;
export const MAX_DELAY = 90;

/** Le nombre de jours sans réponse avant l'étape. `min` à 0 : le jour même, une demi-heure après l'appel. */
export function DelayInput({ value, onChange, label = "Après", min = 1 }: { value: number; onChange: (n: number) => void; label?: string; min?: number }) {
  const id = React.useId();
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Label htmlFor={id} className="font-normal">{label}</Label>
      <Input id={id} type="number" inputMode="numeric" min={min} max={MAX_DELAY} defaultValue={value} onChange={(e) => { const n = Math.floor(Number(e.target.value)); if (e.target.value && n >= min && n <= MAX_DELAY) onChange(n); }} onBlur={(e) => { e.target.value = String(value); }} className="w-20 text-right" />
      <span>{value === 0 ? "jour, 30 min après l'appel" : `${value > 1 ? "jours" : "jour"} sans réponse`}</span>
    </div>
  );
}

/** Le vrai e-mail en petit. Il s'ouvre en grand d'un toucher. */
export function MailThumb({ draft, p, className }: { draft: Draft; p: Prospect; className?: string }) {
  const { html } = useEmailHtml(draft, p);
  const ref = React.useRef<HTMLSpanElement>(null);
  const [width, setWidth] = React.useState(0);
  React.useEffect(() => {
    if (!ref.current) return;
    const seen = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    seen.observe(ref.current);
    return () => seen.disconnect();
  }, []);
  return (
    <span ref={ref} aria-hidden className={cn("relative block overflow-hidden bg-slate-100", className)}>
      {html && width > 0 && <span className="block motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200"><iframe title="" tabIndex={-1} sandbox="allow-same-origin" scrolling="no" width={PAGE} height={900} srcDoc={html} style={{ transform: `scale(${width / PAGE})` }} className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left border-0" /></span>}
    </span>
  );
}

/** Les e-mails d'une campagne, dans l'ordre. Sur téléphone, la rangée glisse au doigt. */
export function MailCards({ messages, p, note, onOpen }: { messages: Step[]; p: Prospect; note?: (i: number) => string; onOpen: (i: number) => void }) {
  const s = useProspection();
  return (
    <ol className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
      {messages.map((m, i) => (
        <li key={i} className={cn("flex shrink-0 snap-start md:w-auto", messages.length > 1 ? "w-[78%]" : "w-full")}>
          <button type="button" onClick={() => onOpen(i)} className="flex w-full flex-col overflow-hidden rounded-xl border bg-card text-left outline-none hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring">
            {isCall(m) ? <span className="block h-52 w-full overflow-hidden border-b bg-emerald-50 p-4 text-slate-800 dark:bg-emerald-950/30 dark:text-foreground"><Phone aria-hidden className="size-5 text-emerald-700 dark:text-emerald-400" /><span className="mt-2 line-clamp-6 whitespace-pre-line break-words text-[13px] leading-relaxed">{fill(m.body, p, s)}</span></span> : <MailThumb draft={m} p={p} className="h-52 w-full border-b" />}
            <span className="block w-full flex-1 p-4 text-sm">
              <span className="block font-semibold">{stepName(messages, i)}{i > 0 && <span className="font-normal text-muted-foreground">, {m.delay ? `${plural(m.delay, "jour")} après${isCall(m) ? "" : ", à 9 h"}` : "30 min après l'appel"}</span>}</span>
              <span className="mt-0.5 line-clamp-2 break-words">{isCall(m) ? "Dans la liste du jour, avec ce script" : fill(m.subject, p, s) || "Sans objet"}</span>
              {note && <span className="mt-1.5 block text-muted-foreground">{note(i)}</span>}
              <span className="mt-2 block font-semibold text-primary">{isCall(m) ? "Voir le script" : "Voir l'e-mail"}</span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Où en est un message : parti, à venir, ou jamais. */
export function messageState(c: Campaign, i: number, s: ProspectionState) {
  const sent = c.recipients.filter((r) => r.sent[i]).length;
  const call = isCall(c.messages[i]);
  const waiting = c.recipients.filter((r) => r.state === "en_cours" && r.sent.length === i).length;
  const first = departures(c, s).find((d) => d.steps[i])?.day;
  const next = waiting ? (c.status === "pause" ? `${waiting} en pause` : `${waiting} à venir${first ? `, dès le ${longDate(first)}` : ""}`) : "";
  if (sent || next) return [sent ? plural(sent, call ? "appel passé" : "envoyé", call ? "appels passés" : "envoyés") : "", next].filter(Boolean).join(", ");
  return c.recipients.some((r) => r.state === "en_cours") ? `Après : ${stepName(c.messages, i - 1).toLowerCase()}` : call ? "Aucun appel passé" : "N'est pas parti";
}
const byId = memo((ps: Prospect[]) => new Map(ps.map((p) => [p.id, p])));
const personOf = (ps: Prospect[], id: string) => byId(ps).get(id);
/** La même chose pour une seule personne. */
export function personMessageState(c: Campaign, r: Recipient, i: number, s: ProspectionState) {
  const call = isCall(c.messages[i]);
  if (r.sent[i]) {
    const done = personOf(s.prospects, r.id)?.history.find((e) => (call ? e.kind === "appel" && e.at === r.sent[i] : e.id === `${c.id}:${i}:${r.id}`));
    return `${call ? "Passé" : "Envoyé"} le ${eventDate(done ?? { at: r.sent[i] })}`;
  }
  if (r.sent[i] === "") return call ? "Sauté : pas de téléphone" : "Sauté : l'appel n'a pas eu lieu";
  if (r.state === "arrete") return `${call ? "Pas d'appel" : "Ne partira pas"} : ${(r.reason ?? "arrêté").replace(/^./, (x) => x.toLowerCase())}`;
  if (r.sent.length !== i) return call ? "Seulement sans réponse" : "Partira seulement sans réponse";
  if (c.status === "pause") return "En pause";
  return `Prévu le ${longDate(expectedDate(c.id, r.id, s) ?? r.next ?? s.day)}`;
}

/** Une personne est-elle encore dans la campagne ? Sinon, pourquoi elle en est sortie. */
export const outOf = (r: Recipient) => (r.state === "en_cours" ? null : r.state === "fini" ? "Parcours terminé, sans réponse" : r.reason ?? "Arrêté");

export type Opened = { index?: number; person?: string };
/** Une personne dans sa campagne : quoi faire, si la campagne continue pour elle, et tout ce qui s'est passé depuis le lancement. */
function PersonPath({ c, r, p }: { c: Campaign; r: Recipient; p: Prospect }) {
  const s = useProspection();
  const now = situation(p, s);
  const out = outOf(r);
  const next = r.sent.length;
  const more = p.history.some((e) => e.more);
  React.useEffect(() => { if (more) loadTexts([p.id]).catch(() => toast.error("Les messages complets ne se chargent pas")); }, [p.id, more]);
  // Le premier message de cette campagne ; ce qui précède est dans la fiche.
  const first = c.messages.map((_, i) => `${c.id}:${i}:${r.id}`).find((id) => p.history.some((e) => e.id === id));
  const started = r.sent.some(Boolean);
  return (
    <div className="space-y-5">
      <div className="divide-y rounded-2xl border bg-card">
        <div className="p-4"><div className="flex items-center justify-between gap-2"><p className="text-[13px] font-semibold text-muted-foreground">Maintenant</p><StatusPill status={p.status} /></div><p className="mt-1 break-words text-lg font-semibold leading-snug">{now.title}</p>{now.why && <p className="mt-0.5 line-clamp-4 break-words text-[15px]">{now.why}</p>}</div>
        <div className="p-4"><div className="flex items-center justify-between gap-2"><p className="text-[13px] font-semibold text-muted-foreground">Dans cette campagne</p><InOut r={r} /></div>
          <p className="mt-1 text-[15px]">{out ? <><span className="font-semibold">{out}.</span> Plus rien n&apos;est prévu, plus rien ne part tout seul.</> : `${plural(next, "étape faite", "étapes faites")}, ${plural(c.messages.length - next, "prévue")}.`}</p>
        </div>
      </div>
      {!out && <section className="space-y-3"><div><h3 className="font-semibold">Prévu</h3><p className="text-sm text-muted-foreground">Tout s&apos;arrête dès qu&apos;il répond.</p></div>
        <ol className="divide-y divide-dashed rounded-2xl border border-dashed border-slate-300 px-4 dark:border-border">{c.messages.slice(next).map((m, k) => (
          <li key={k} className="flex items-center gap-3 py-3 text-muted-foreground"><span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-400">{isCall(m) ? <Phone className="size-4" /> : <Mail className="size-4" />}</span><p className="min-w-0 flex-1 text-sm"><span className={cn("block text-[15px] font-semibold", k === 0 && "text-foreground")}>{stepName(c.messages, next + k)}</span>{k === 0 ? personMessageState(c, r, next, s) : `${m.delay ? plural(m.delay, "jour") : "30 min"} après ${isCall(c.messages[next + k - 1]) ? "l'appel" : "l'e-mail"}`}</p></li>
        ))}</ol></section>}
      {started && <section className="space-y-3"><h3 className="flex items-center gap-2 font-semibold"><span aria-hidden className="flex size-5 items-center justify-center rounded-full bg-green-700 text-white"><Check className="size-3" strokeWidth={3} /></span>Déjà fait</h3><History p={p} from={first} /></section>}
      <SheetFooter><Button asChild className="h-12 text-base"><Link href={ficheHref(r.id)}>Ouvrir sa fiche</Link></Button></SheetFooter>
    </div>
  );
}
/** Encore dans la campagne, ou sortie : la même pastille partout. */
export function InOut({ r }: { r: Recipient }) {
  const out = outOf(r);
  return <span className={cn("shrink-0 rounded-md px-2 py-0.5 text-[13px] font-semibold", out ? "bg-slate-200 text-slate-700 dark:bg-muted dark:text-muted-foreground" : "bg-green-100 text-green-900")}>{out ? (r.state === "fini" ? "Terminé" : "Sorti") : "En cours"}</span>;
}

/** Un e-mail en grand pour tous les destinataires, ou une personne et son parcours. */
export function CampaignMailSheet({ c, opened, onChange }: { c: Campaign; opened: Opened | null; onChange: (o: Opened | null) => void }) {
  // Le contenu reste affiché pendant que le panneau se referme.
  const [last, setLast] = React.useState<Opened>({});
  React.useEffect(() => { if (opened) setLast(opened); }, [opened]);
  const { index: at, person } = opened ?? last;
  const index = at ?? 0;
  const s = useProspection();
  const [draft, setDraft] = React.useState<(Draft & { delay: number }) | null>(null);
  React.useEffect(() => setDraft(null), [opened]);
  const r = person ? c.recipients.find((x) => x.id === person) : undefined;
  const people = React.useMemo(() => {
    const byId = new Map(s.prospects.map((p) => [p.id, p]));
    // Seulement ceux qui ont reçu ce message, ou qui peuvent encore le recevoir.
    const concerned = c.recipients.filter((x) => x.sent[index] || x.state === "en_cours");
    const found = (person ? [person] : (concerned.length ? concerned : c.recipients).map((x) => x.id)).flatMap((id) => byId.get(id) ?? []);
    return found.length ? found : [SAMPLE];
  }, [s.prospects, c.recipients, person, index]);
  const message = c.messages[index];
  const call = isCall(message);
  const editable = !person && canEditMessage(c, index);
  const save = () => { if (!draft) return; editCampaignMessage(c.id, index, draft); setDraft(null); toast.success(call ? "Script enregistré" : "E-mail enregistré"); };
  const name = stepName(c.messages, index);
  return (
    <Sheet open={!!opened} onOpenChange={(v) => !v && onChange(null)} size={draft ? "lg" : "md"} title={draft ? `Modifier : ${name.toLowerCase()}` : r ? displayName(people[0]) : c.name} description={draft ? (call ? "Le script affiché pendant l'appel." : "Ce message n'est encore parti chez personne.") : r ? [underName(people[0], false), people[0].email].filter(Boolean).join(", ") : undefined}>
      {draft ? (
        <div className="space-y-4">
          {index > 0 && !c.recipients.some((x) => x.sent.length > index) && <DelayInput min={!call && isCall(c.messages[index - 1]) ? 0 : 1} value={draft.delay} onChange={(delay) => setDraft({ ...draft, delay })} />}
          <MessageEditor kind={call ? "appel" : "email"} draft={draft} onChange={(d) => setDraft({ ...d, delay: draft.delay })} people={people} />
          <SheetFooter className="max-md:flex-col-reverse"><Button variant="outline" className="h-11 md:h-10" onClick={() => setDraft(null)}>Annuler</Button><Button className="h-11 md:h-10" disabled={!!draftError(draft, call ? "appel" : "email")} onClick={save}>Enregistrer</Button></SheetFooter>
        </div>
      ) : r ? <PersonPath c={c} r={r} p={people[0]} /> : (
        <div className="space-y-4">
          {c.messages.length > 1 && <Tabs label="Étapes" value={String(index)} onChange={(v) => onChange({ index: Number(v) })} items={c.messages.map((_, i) => [String(i), stepName(c.messages, i)] as const)} />}
          <p className="text-sm font-medium">{messageState(c, index, s)}</p>
          <PreviewCard key={index} kind={call ? "appel" : "email"} draft={message} people={people} />
          {editable && <SheetFooter><Button variant="outline" className="h-11 md:h-10" onClick={() => setDraft({ ...message })}>{call ? "Modifier le script" : index ? "Modifier l'e-mail ou le délai" : "Modifier cet e-mail"}</Button></SheetFooter>}
        </div>
      )}
    </Sheet>
  );
}
