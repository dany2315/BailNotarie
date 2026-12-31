"use client";

import * as React from "react";
import { ArrowUp, Bot, ChevronDown, FileText, MessageCircle, Phone, PhoneCall, StickyNote, Tag, TriangleAlert, UserCheck, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { readQuoted } from "@/lib/actions/prospection";
import { autoNext, canSend, daysBetween, displayName, editProspect, fill, isBlocked, isMobile, loadTexts, sendEmail, setStatus, useProspection, weekDate, type EventKind, type Prospect, type ProspectEvent } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { ContactForm } from "./contact-form";
import { HOME, SendingOff } from "./ui";
import { WhatsAppSheet } from "./whatsapp";
import { MeetingSheet } from "./meeting";
import { RecapSheet } from "./recap";
import { useKept } from "./sheet";
import { RichText, Signature } from "./rich-text";

/* La conversation avec une personne, dans l'ordre où elle a eu lieu : nos messages à droite, les siens à gauche. */

/** Les vrais échanges : ils font exister une conversation. */
const TALK = new Set<EventKind>(["email", "whatsapp", "reponse", "absence", "appel", "ligne"]);
/** Au milieu du fil, en petit : ce qui s'est passé entre deux messages. */
const BETWEEN: Partial<Record<EventKind, LucideIcon>> = { appel: Phone, ligne: PhoneCall, note: StickyNote, statut: Tag, inscrit: UserCheck };
export const talkOf = (p: Prospect) => p.history.filter((e) => TALK.has(e.kind));
export const hasTalk = (p: Prospect) => p.history.some((e) => TALK.has(e.kind));
const threadOf = (p: Prospect) => p.history.filter((e) => TALK.has(e.kind) || (!!BETWEEN[e.kind] && (e.kind !== "note" || !!e.text)));
export const lastTime = (p: Prospect) => { const e = talkOf(p)[0]; return e?.time ?? `${e?.at ?? "2000-01-01"}T12:00:00.000Z`; };

export const hour = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
export const dayTitle = (iso: string, today: string) => { const n = daysBetween(iso, today); return n === 0 ? "Aujourd'hui" : n === 1 ? "Hier" : weekDate(iso).replace(/^./, (c) => c.toUpperCase()); };
export const subjectOf = (e: ProspectEvent) => e.mail?.subject ?? (e.kind === "email" ? e.title.split(" : ").slice(1).join(" : ") : "");
const bareSubject = (s: string) => s.replace(/^((re|tr|fwd?|test)\s*:\s*|\[test\]\s*)+/gi, "").trim().toLowerCase();
const weight = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(n / 1e3))} Ko`);

type Outgoing = { subject: string; body: string; failed?: string };

export function Conversation({ p, className, autoFocus }: { p: Prospect; className?: string; autoFocus?: boolean }) {
  const s = useProspection();
  const more = threadOf(p).some((e) => e.more);
  React.useEffect(() => { if (more) loadTexts([p.id]).catch(() => toast.error("Les messages complets ne se chargent pas")); }, [p.id, more]);
  const [outgoing, setOutgoing] = React.useState<Outgoing | null>(null);
  const events = [...threadOf(p)].reverse();
  const box = React.useRef<HTMLDivElement>(null);
  const count = events.length + (outgoing ? 1 : 0);
  const seen = React.useRef({ id: "", count: 0 });
  // Ouverture : directement au dernier message. Ensuite, un nouveau message fait défiler en douceur.
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const first = seen.current.id !== p.id;
    if (first || count > seen.current.count) el.scrollTo({ top: el.scrollHeight, behavior: first || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    seen.current = { id: p.id, count };
  }, [p.id, count, more]);

  const send = async (subject: string, body: string) => {
    setOutgoing({ subject, body });
    try {
      const result = await sendEmail(p.id, { subject, body });
      if (result.success) { setOutgoing(null); return true; }
      setOutgoing({ subject, body, failed: result.error });
    } catch { setOutgoing({ subject, body, failed: "La connexion a coupé. Il est peut-être parti : regardez l'historique avant de recommencer." }); }
    return false;
  };

  let day = "";
  let subject = "";
  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div ref={box} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6" tabIndex={0} role="log" aria-label={`Conversation avec ${displayName(p)}`}>
        {!events.length && !outgoing && <p className="px-6 py-10 text-center text-sm text-muted-foreground">Vous ne vous êtes pas encore parlé.</p>}
        <ol className="flex flex-col gap-2">
          {events.map((e) => {
            const title = subjectOf(e);
            const newDay = e.at !== day;
            const newSubject = !!title && bareSubject(title) !== bareSubject(subject);
            day = e.at;
            if (title) subject = title;
            return (
              <React.Fragment key={e.id}>
                {newDay && <li className="mt-3 text-center text-xs font-semibold text-slate-600 first:mt-0 dark:text-muted-foreground">{dayTitle(e.at, s.day)}</li>}
                {newSubject && <li className="px-6 pb-1 text-center text-[13px] text-muted-foreground"><span className="sr-only">Objet : </span>{title.replace(/^((re|tr)\s*:\s*)+/i, "")}</li>}
                {BETWEEN[e.kind] ? <Between e={e} /> : e.kind === "absence" ? <Absence e={e} /> : <Bubble e={e} p={p} />}
              </React.Fragment>
            );
          })}
          {outgoing && (
            <li className="flex flex-col items-end motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:duration-300">
              <p className={cn("max-w-[85%] whitespace-pre-line break-words rounded-[20px] rounded-br-md px-4 py-2.5 text-[15px] leading-relaxed sm:max-w-[75%]", outgoing.failed ? "border border-red-300 bg-red-50 text-red-950" : "bg-primary/85 text-primary-foreground")}>{outgoing.body}</p>
              <p role={outgoing.failed ? "alert" : "status"} className={cn("mt-1 max-w-[85%] px-1 text-right text-xs", outgoing.failed ? "font-medium text-red-700" : "text-muted-foreground")}>{outgoing.failed ? `Pas envoyé. ${outgoing.failed}` : "Envoi…"}</p>
            </li>
          )}
        </ol>
      </div>
      <Composer key={p.id} p={p} subject={subject} busy={!!outgoing && !outgoing.failed} onSend={send} autoFocus={autoFocus} />
    </div>
  );
}

const LONG = 650;
function Bubble({ e, p }: { e: ProspectEvent; p: Prospect }) {
  const mine = e.kind !== "reponse";
  const text = e.text ?? "";
  const [open, setOpen] = React.useState(false);
  const long = text.length > LONG || text.split("\n").length > 14;
  const [quoted, setQuoted] = React.useState<string | null>(null);
  const showQuoted = async () => { if (quoted !== null) return setQuoted(null); try { setQuoted(await readQuoted(e.id)); } catch { toast.error("Le message cité ne se charge pas"); } };
  const link = cn("inline-flex min-h-8 items-center text-[13px] font-semibold underline-offset-2 hover:underline", mine ? "text-primary-foreground" : "text-primary");
  return (
    <li className={cn("flex flex-col", mine ? "items-end" : "items-start motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200")}>
      <div className={cn("max-w-[88%] rounded-[20px] px-4 py-2.5 text-[15px] leading-relaxed sm:max-w-[75%]", mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-slate-100 text-slate-950 dark:bg-muted dark:text-foreground")}>
        <span className="sr-only">{mine ? "Vous : " : `${displayName(p)} : `}</span>
        {e.more ? <span className="opacity-80">Chargement…</span> : text && <p className={cn("whitespace-pre-line break-words [overflow-wrap:anywhere]", long && !open && "line-clamp-[9]")}><RichText text={text} plain={e.mail?.unsure} /></p>}
        {long && !e.more && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={link}>{open ? "Réduire" : "Voir tout le message"}</button>}
        {!mine && e.mail && <Signature mail={e.mail} />}
        {!!e.mail?.files?.length && <ul className={cn("flex flex-col gap-1.5", text && "mt-2")}>{e.mail.files.map((f) => (
          <li key={f.id}><a href={`${HOME}/piece/${encodeURIComponent(e.id)}/${encodeURIComponent(f.id)}`} target="_blank" rel="noopener" className="flex min-h-11 items-center gap-2.5 rounded-xl bg-white px-3 py-2 text-slate-950 transition-transform active:scale-[0.98] dark:bg-background dark:text-foreground"><FileText className="size-5 shrink-0 text-primary" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{f.name}</span>{!!f.size && <span className="block text-xs text-muted-foreground">{weight(f.size)}</span>}</span></a></li>
        ))}</ul>}
        {e.mail?.quoted && <><button type="button" aria-expanded={quoted !== null} onClick={() => void showQuoted()} className={cn(link, "block font-medium text-slate-600 dark:text-muted-foreground")}>{quoted === null ? "Voir le message cité" : "Masquer le message cité"}</button>{quoted !== null && <p className="mt-1 whitespace-pre-line break-words border-l-2 border-slate-300 pl-3 text-[13px] text-slate-600 dark:text-muted-foreground">{quoted}</p>}</>}
      </div>
      <p className="mt-1 px-1 text-xs text-muted-foreground">{e.kind === "whatsapp" && "WhatsApp, "}{e.time && <time dateTime={e.time}>{hour(e.time)}</time>}</p>
      {!mine && e.mail?.unsure && <p className="mt-1 flex max-w-[88%] items-start gap-1.5 px-1 text-[13px] text-amber-900"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" />L&apos;expéditeur n&apos;a pas pu être vérifié. N&apos;ouvrez pas de pièce jointe sans être sûr de lui.</p>}
      {!mine && e.mail?.from && e.mail.from !== p.email && <p className="mt-1 max-w-[88%] break-words px-1 text-[13px] text-muted-foreground">Écrit depuis {e.mail.from}.{!e.mail.unsure && p.status !== "stop" && <button type="button" onClick={() => { editProspect(p.id, { email: e.mail!.from! }); toast.success("Adresse mise à jour", { description: "Votre prochaine réponse part à cette adresse." }); }} className="ml-1 min-h-8 font-semibold text-primary hover:underline">Lui répondre à cette adresse</button>}</p>}
    </li>
  );
}

/** Un appel, une note ou un changement, à sa place dans le fil. */
function Between({ e }: { e: ProspectEvent }) {
  const Icon = BETWEEN[e.kind]!;
  const note = e.kind === "note";
  return (
    <li className={cn("mx-auto max-w-[88%] rounded-2xl px-3.5 py-2 text-center text-[13px] leading-snug", note ? "bg-amber-50 text-amber-950" : "text-muted-foreground")}>
      <Icon aria-hidden className="mr-1.5 inline size-3.5 align-[-2px]" />{!note && <span className={e.text ? "font-medium" : ""}>{e.title.replace(/^Statut : /, "")}</span>}{note && <span className="sr-only">Note : </span>}
      {e.text && <span className={cn("whitespace-pre-line break-words", !note && "mt-0.5 block rounded-xl bg-amber-50 px-3 py-1.5 text-amber-950")}>{e.text}</span>}{e.time && <time dateTime={e.time} className="ml-1.5 whitespace-nowrap opacity-80">{hour(e.time)}</time>}
    </li>
  );
}

/** Message d'absence : visible, mais discret. Les relances continuent. */
function Absence({ e }: { e: ProspectEvent }) {
  return (
    <li className="mx-auto w-full max-w-md py-1">
      <details className="group rounded-2xl border border-dashed px-4 py-1.5 text-center text-[13px] text-muted-foreground"><summary className="flex min-h-8 cursor-pointer list-none items-center justify-center gap-1.5 [&::-webkit-details-marker]:hidden"><Bot className="size-4 shrink-0" />Réponse automatique<span className="font-semibold text-primary group-open:hidden">Lire</span></summary><p className="whitespace-pre-line break-words pb-2 text-left">{e.text}</p></details>
    </li>
  );
}

function Composer({ p, subject, busy, onSend, autoFocus }: { p: Prospect; subject: string; busy: boolean; onSend: (subject: string, body: string) => Promise<boolean>; autoFocus?: boolean }) {
  const s = useProspection();
  // `object` : seulement pour un premier e-mail, ou quand un modèle apporte le sien.
  const [{ body, object }, keep, forget] = useKept(`fil/${p.id}`, () => ({ body: "", object: "" }));
  const setBody = (next: string) => keep({ body: next, object });
  const area = React.useRef<HTMLTextAreaElement>(null);
  // Le champ grandit avec le texte, jusqu'à une dizaine de lignes.
  React.useLayoutEffect(() => { const el = area.current; if (!el) return; el.style.height = "0px"; el.style.height = `${Math.min(el.scrollHeight, 240)}px`; }, [body]);
  React.useEffect(() => { if (autoFocus && window.matchMedia("(hover: hover)").matches) area.current?.focus({ preventScroll: true }); }, [autoFocus]);
  const thread = subject.replace(/^((re|tr)\s*:\s*)+/i, "").trim();
  const asks = !thread || !!object;
  const ready = !!body.trim() && !busy;
  const send = async () => {
    if (!ready) return;
    const before = { body: body.trim(), object };
    keep({ body: "", object: "" });
    if (await onSend(asks ? object.trim() || "Bail notarié" : `Re: ${thread}`, before.body)) forget();
    else keep(before);
  };
  const [panel, setPanel] = React.useState<"rappel" | "recap" | "whatsapp" | "mail" | null>(null);
  const close = () => setPanel(null);
  const quick = "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border bg-background px-3.5 text-[13px] font-semibold hover:bg-muted md:min-h-9";
  if (p.optedOut || isBlocked(p, s)) return <p className="border-t bg-red-50 px-4 py-4 text-center text-sm text-red-900">{p.optedOut ? "Cette personne ne veut plus être contactée." : "Cette personne est dans « Ne plus contacter »."} Vous ne pouvez plus lui écrire.</p>;
  const emails = s.templates.filter((t) => t.kind === "email" && t.body.trim());
  const auto = p.waiting ? null : autoNext(p.id, s);
  const signed = p.status === "inscrit";
  return (
    <div className="border-t bg-background/80 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-xl [@media(prefers-reduced-transparency:reduce)]:bg-background sm:px-4">
      <div className="-mx-1 mb-2.5 flex gap-2 overflow-x-auto px-1 [scrollbar-width:none]" role="group" aria-label={p.waiting ? "Classer cette réponse" : "Aide à l'écriture"}>
        {p.waiting && <>
          {!signed && p.status !== "interesse" && <button type="button" className={quick} onClick={() => setPanel("recap")}>Intéressé</button>}
          <button type="button" className={quick} onClick={() => setPanel("rappel")}>À rappeler</button>
          {!signed && p.status !== "pas_interesse" && <button type="button" className={quick} onClick={() => { setStatus([p.id], "pas_interesse"); toast.success("Pas intéressé", { description: "Plus rien ne part. On réessaie dans 6 mois." }); }}>Pas intéressé</button>}
          <button type="button" className={quick} onClick={() => { editProspect(p.id, { waiting: false }, { kind: "statut", title: "Rien à répondre" }); toast.success("Classé, sans réponse à faire"); }}>Rien à répondre</button>
        </>}
        {!!p.email && canSend(s) && emails.length > 0 && <DropdownMenu>
          <DropdownMenuTrigger className={quick}>Modèles<ChevronDown className="size-3.5" /></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-72 max-w-[85vw] overflow-y-auto">{emails.map((t) => <DropdownMenuItem key={t.id} className="min-h-11 md:min-h-9" onSelect={() => { keep({ body: fill(t.body, p, s), object: fill(t.subject, p, s) }); }}>{t.name}</DropdownMenuItem>)}</DropdownMenuContent>
        </DropdownMenu>}
        {isMobile(p.telephone) && <button type="button" className={quick} onClick={() => setPanel("whatsapp")}><MessageCircle className="size-3.5" />WhatsApp</button>}
      </div>
      <RecapSheet p={p} open={panel === "recap"} onClose={close} />
      <MeetingSheet p={p} open={panel === "rappel"} onClose={close} />
      <WhatsAppSheet p={p} open={panel === "whatsapp"} onClose={close} />
      <ContactForm open={panel === "mail"} onOpenChange={(v) => { if (!v) close(); }} prospect={p} />
      {auto && <p className="mb-2 px-1 text-[13px] text-muted-foreground">Si vous écrivez, la campagne s&apos;arrête pour cette personne.</p>}
      {!canSend(s) ? <SendingOff /> : !p.email ? <div className="flex items-center justify-between gap-3 py-1 text-sm text-muted-foreground"><span>Pas d&apos;adresse e-mail sur sa fiche.</span><Button type="button" variant="outline" className="h-11 md:h-10" onClick={() => setPanel("mail")}>Ajouter</Button></div> : (
        <form className="rounded-[24px] border border-slate-300 bg-background transition-[border-color,box-shadow] focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15 dark:border-input" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          {asks && <div className="flex items-center gap-2 border-b pl-4 pr-2"><label htmlFor={`objet-${p.id}`} className="text-sm text-muted-foreground">Objet</label><input id={`objet-${p.id}`} maxLength={300} value={object} onChange={(e) => keep({ body, object: e.target.value })} placeholder="Bail notarié" className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-[15px]" /></div>}
          <div className="flex items-end gap-2 p-1.5 pl-4">
            <label htmlFor={`fil-${p.id}`} className="sr-only">Votre message</label>
            <textarea ref={area} id={`fil-${p.id}`} rows={1} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(); } }} placeholder={`${p.waiting ? "Répondre à" : "Écrire à"} ${p.prenom || displayName(p)}`} className="max-h-60 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-base leading-6 outline-none placeholder:text-muted-foreground md:text-[15px]" />
            <Button type="submit" size="icon" aria-label="Envoyer" title="Envoyer (Ctrl + Entrée)" disabled={!ready} className="!size-9 rounded-full disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100 max-md:!size-10 dark:disabled:bg-muted"><ArrowUp className="size-5" strokeWidth={2.5} /></Button>
          </div>
        </form>
      )}
    </div>
  );
}
