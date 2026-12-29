"use client";

import * as React from "react";
import Link from "next/link";
import { Phone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { canEditMessage, departures, displayName, editCampaignMessage, eventDate, expectedDate, fill, isCall, longDate, memo, SAMPLE, stepName, useProspection, type Campaign, type Prospect, type ProspectionState, type Recipient, type Step, underName } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { draftError, MessageEditor, PreviewCard, useEmailHtml, type Draft } from "./message-editor";
import { Sheet, SheetFooter } from "./sheet";
import { ficheHref, plural, Tabs } from "./ui";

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
              <span className="block font-semibold">{stepName(messages, i)}{i > 0 && <span className="font-normal text-muted-foreground">, {m.delay ? `${plural(m.delay, "jour")} après` : "30 min après l'appel"}</span>}</span>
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

export type Opened = { index: number; person?: string };
/** Un e-mail en grand : pour tous les destinataires, ou pour une personne. */
export function CampaignMailSheet({ c, opened, onChange }: { c: Campaign; opened: Opened | null; onChange: (o: Opened | null) => void }) {
  // Le contenu reste affiché pendant que le panneau se referme.
  const [last, setLast] = React.useState<Opened>({ index: 0 });
  React.useEffect(() => { if (opened) setLast(opened); }, [opened]);
  const { index, person } = opened ?? last;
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
      ) : (
        <div className="space-y-4">
          {c.messages.length > 1 && <Tabs label="Étapes" value={String(index)} onChange={(v) => onChange({ index: Number(v), person })} items={c.messages.map((_, i) => [String(i), stepName(c.messages, i)] as const)} />}
          <p className="text-sm font-medium">{r ? personMessageState(c, r, index, s) : messageState(c, index, s)}</p>
          <PreviewCard key={person ?? index} kind={call ? "appel" : "email"} draft={message} people={people} />
          {(r || editable) && <SheetFooter>{r ? <Button asChild variant="outline" className="h-11 md:h-10"><Link href={ficheHref(r.id)}>Ouvrir la fiche</Link></Button> : <Button variant="outline" className="h-11 md:h-10" onClick={() => setDraft({ ...message })}>{call ? "Modifier le script" : index ? "Modifier l'e-mail ou le délai" : "Modifier cet e-mail"}</Button>}</SheetFooter>}
        </div>
      )}
    </Sheet>
  );
}
