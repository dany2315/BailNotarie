"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { sendTestEmail } from "@/lib/actions/prospection";
import { canSend, contactName, FALLBACK_KEYS, fill, flush, getProspection, missingFor, newId, originSentence, patchProspection, SAMPLE, unknownVariables, usedVariables, useProspection, VARIABLES, type Prospect, type Template } from "@/lib/prospection/store";
import { plural, Tabs } from "./ui";

export type Draft = { subject: string; body: string };
/** Ce qui empêche l'envoi, écrit pour être corrigé tout de suite. */
export function draftError(d: Draft, kind: Template["kind"] = "email") {
  if (kind === "email" && !d.subject.trim()) return "Écrivez un objet.";
  if (!d.body.trim()) return "Écrivez un texte.";
  const wrong = unknownVariables(`${d.subject}\n${d.body}`);
  return wrong.length ? `À corriger : ${wrong.join(", ")}. Effacez, puis utilisez les boutons « Insérer ».` : "";
}

/** Aperçus déjà mis en page : ils se rouvrent sans attendre. */
const pages = new Map<string, string>();
/** L'e-mail mis en page par le serveur, comme il sera reçu. */
export function useEmailHtml(draft: Draft, p: Prospect, wait = 0) {
  const s = useProspection();
  const payload = JSON.stringify({ id: p.id, body: fill(draft.body, p, s), name: s.sender.name, role: s.sender.role, origin: originSentence(p) });
  const [html, setHtml] = React.useState(() => pages.get(payload) ?? "");
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    const ready = pages.get(payload);
    if (ready) { setHtml(ready); setFailed(false); return; }
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/interface/affiliation/prospection/apercu", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, signal: stop.signal });
        if (!res.ok) throw new Error();
        const text = await res.text();
        if (pages.size > 80) pages.clear();
        pages.set(payload, text);
        setHtml(text);
        setFailed(false);
      } catch { if (!stop.signal.aborted) setFailed(true); }
    }, wait);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [payload, wait]);
  return { html, failed };
}

/** L'aperçu entier, dans un cadre à sa hauteur. */
function EmailPreview({ draft, p }: { draft: Draft; p: Prospect }) {
  const { html, failed } = useEmailHtml(draft, p, 200);
  const [height, setHeight] = React.useState(560);
  const ref = React.useRef<HTMLIFrameElement>(null);
  const fit = () => { const body = ref.current?.contentDocument?.body; if (body?.scrollHeight) setHeight(Math.max(body.scrollHeight, 240)); };
  React.useEffect(() => {
    if (!ref.current) return;
    const watch = new ResizeObserver(fit);
    watch.observe(ref.current.parentElement!);
    return () => watch.disconnect();
  }, []);
  return (
    <div>
      {failed && <p role="alert" className="border-b bg-amber-50 px-4 py-2 text-sm text-amber-900">L&apos;aperçu ne se charge pas. Votre texte est gardé.</p>}
      {/* Aucun script autorisé dans l'aperçu. */}
      {!html && !failed && <p className="p-4 text-sm text-muted-foreground">Chargement de l'aperçu…</p>}
      <iframe ref={ref} title="Aperçu de l'e-mail" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" srcDoc={html} onLoad={fit} style={{ height: html ? height : 240 }} className="block w-full bg-slate-100" />
    </div>
  );
}

/** Le script d'un appel : un titre court au début de chaque partie. */
export function Script({ text }: { text: string }) {
  return (
    <div className="space-y-4">
      {text.trim().split(/\n\s*\n/).map((part, i) => {
        const [first, ...rest] = part.split("\n");
        const titled = rest.length > 0 && first.length < 40 && !/[.,?!:]$/.test(first.trim());
        return <div key={i}>{titled && <p className="text-[13px] font-semibold text-muted-foreground">{first}</p>}<p className="whitespace-pre-line text-[15px] leading-relaxed [overflow-wrap:anywhere]">{titled ? rest.join("\n") : part}</p></div>;
      })}
    </div>
  );
}

/** Ce que reçoit une personne, avec les flèches pour passer à la suivante. */
export function PreviewCard({ draft, kind = "email", people: list }: { draft: Draft; kind?: Template["kind"]; people: Prospect[] }) {
  const s = useProspection();
  const [index, setIndex] = React.useState(0);
  const at = Math.min(index, list.length - 1);
  const p = list[at];
  const here = missingFor(`${draft.subject}\n${draft.body}`, p, s);
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-start gap-2 border-b p-4">
        <div className="min-w-0 flex-1 text-sm">
          {kind === "email" && <p className="break-words text-base font-semibold leading-snug">{fill(draft.subject, p, s).trim() || "Sans objet"}</p>}
          {kind === "email" && <p className="mt-1 text-muted-foreground">De : {s.sender.name}, BailNotarie</p>}
          <p className="break-words text-muted-foreground">À : {Array.from(new Set([contactName(p), p.societe].filter(Boolean))).join(", ")}</p>
          {here.length > 0 && <p className="mt-1 text-amber-800">{here.map((k) => VARIABLES.find(([v]) => v === k)![1]).join(", ")} : information manquante, remplacée.</p>}
        </div>
        {list.length > 1 && <div className="flex shrink-0 items-center gap-1">
          <Button type="button" variant="outline" size="icon" className="size-11 md:size-9" aria-label="Destinataire précédent" disabled={at === 0} onClick={() => setIndex(at - 1)}><ChevronLeft className="size-4" /></Button>
          <span className="min-w-12 text-center text-xs tabular-nums text-muted-foreground">{at + 1} / {list.length}</span>
          <Button type="button" variant="outline" size="icon" className="size-11 md:size-9" aria-label="Destinataire suivant" disabled={at === list.length - 1} onClick={() => setIndex(at + 1)}><ChevronRight className="size-4" /></Button>
        </div>}
      </div>
      {kind === "appel" ? <div className="p-4"><Script text={fill(draft.body, p, s)} /></div> : kind === "email" ? <EmailPreview draft={draft} p={p} /> : <div className="bg-[#e7f5e9] p-4"><p className="ml-auto max-w-[92%] whitespace-pre-line rounded-2xl rounded-tr-md bg-white p-3.5 text-[14.5px] leading-relaxed text-slate-800 shadow-sm [overflow-wrap:anywhere]">{fill(draft.body, p, s)}</p></div>}
    </div>
  );
}

/** Écrire un message et le voir tel que chaque personne le recevra. */
export function MessageEditor({ draft, onChange, kind = "email", people }: { draft: Draft; onChange: (d: Draft) => void; kind?: Template["kind"]; people: Prospect[] }) {
  const s = useProspection();
  const id = React.useId();
  const [side, setSide] = React.useState<"ecrire" | "apercu">("ecrire");
  const subject = React.useRef<HTMLInputElement>(null);
  const body = React.useRef<HTMLTextAreaElement>(null);
  const last = React.useRef<"subject" | "body">("body");
  const list = people.length ? people : [SAMPLE];
  const text = `${draft.subject}\n${draft.body}`;
  const used = usedVariables(text).filter((k) => (FALLBACK_KEYS as readonly string[]).includes(k));
  const gaps = used.map((key) => ({ key, label: VARIABLES.find(([k]) => k === key)![1], count: list.filter((x) => missingFor(`{{${key}}}`, x, s).length).length })).filter((g) => g.count);
  const wrong = unknownVariables(text);

  const insert = (key: string) => {
    const field = kind === "email" ? last.current : "body";
    const el = field === "subject" ? subject.current : body.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    const token = `{{${key}}}`;
    onChange({ ...draft, [field]: el.value.slice(0, start) + token + el.value.slice(end) });
    requestAnimationFrame(() => { el.focus({ preventScroll: true }); el.setSelectionRange(start + token.length, start + token.length); });
  };

  return (
    <div className="min-w-0 space-y-4">
      <Tabs label="Écrire ou voir" className="lg:hidden" value={side} onChange={setSide} items={[["ecrire", "Écrire"], ["apercu", "Aperçu"]]} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <div className={cn("space-y-4", side !== "ecrire" && "hidden lg:block")}>
          {kind === "email" && <div className="space-y-1.5"><Label htmlFor={`${id}s`}>Objet</Label><Input id={`${id}s`} ref={subject} value={draft.subject} onFocus={() => (last.current = "subject")} onChange={(e) => onChange({ ...draft, subject: e.target.value })} /></div>}
          <div className="space-y-1.5"><Label htmlFor={`${id}b`}>{kind === "appel" ? "Script" : "Message"}</Label><Textarea id={`${id}b`} ref={body} value={draft.body} onFocus={() => (last.current = "body")} onChange={(e) => onChange({ ...draft, body: e.target.value })} className={cn("leading-relaxed", kind !== "whatsapp" ? "min-h-72" : "min-h-44")} /></div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Insérer</p>
            <div className="flex flex-wrap gap-2">{VARIABLES.map(([key, label]) => <button key={key} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(key)} title={`{{${key}}}`} className="inline-flex min-h-11 md:min-h-9 items-center rounded-full border px-3 text-[13px] font-medium transition-colors hover:bg-muted active:bg-muted">{label}</button>)}</div>
            {kind === "email" && <p className="text-[13px] text-muted-foreground">Un lien seul sur sa ligne devient un bouton.</p>}
          </div>
          {wrong.length > 0 && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900">{draftError(draft, kind)}</p>}
          {gaps.length > 0 && (
            <div className="space-y-3 rounded-lg bg-muted p-3.5">
              <p className="text-sm font-semibold">Quand l&apos;information manque</p>
              {gaps.map((g) => (
                <div key={g.key} className="space-y-1">
                  <Label htmlFor={`${id}${g.key}`} className="text-[13px] font-normal leading-snug">{g.label} : manque pour {plural(g.count, "personne")}{". Écrire à la place\u00a0:"}</Label>
                  <Input id={`${id}${g.key}`} className="bg-background" value={s.fallbacks[g.key] ?? ""} placeholder={g.key === "prenom" ? "Rien, soit « Bonjour, »" : "Rien"} onChange={(e) => patchProspection({ fallbacks: { ...getProspection().fallbacks, [g.key]: e.target.value } })} />
                </div>
              ))}
            </div>
          )}
        </div>
        <div className={cn("min-w-0 space-y-2", side !== "apercu" && "hidden lg:block")}>
          <PreviewCard kind={kind} draft={draft} people={list} />
        </div>
      </div>
    </div>
  );
}

/** Envoie ce message à la personne connectée, tel qu'il sera reçu. */
export function TestButton({ draft, p }: { draft: Draft; p?: Prospect }) {
  const s = useProspection();
  const [busy, setBusy] = React.useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await flush();
      const result = await sendTestEmail({ subject: draft.subject, body: draft.body, prospectId: p?.id });
      if (result.success) toast.success("Test envoyé", { description: `${result.message} Répondre à ce test vous écrit à vous : seules les réponses des prospects arrivent dans la Messagerie.` });
      else toast.error("Le test n'est pas parti", { description: result.error });
    } catch { toast.error("Le test n'est pas parti", { description: "Vérifiez votre connexion, puis réessayez." }); }
    setBusy(false);
  };
  return <Button type="button" variant="outline" className="h-11 md:h-10" disabled={busy || !canSend(s) || !!draftError(draft)} onClick={() => void send()}>{busy ? "Envoi du test…" : "M'envoyer un test"}</Button>;
}

const show = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

/** Remplacer le modèle ouvert, ou en créer un autre. */
export function SaveTemplateButton({ draft, kind, templateId, onSaved }: { draft: Draft; kind: Template["kind"]; templateId?: string; onSaved?: (id: string) => void }) {
  const s = useProspection();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const current = s.templates.find((t) => t.id === templateId);
  const done = (id: string, message: string) => { setOpen(false); setName(""); onSaved?.(id); toast.success(message); };
  if (!open) return <Button type="button" variant="outline" className="h-11 md:h-10" disabled={!!draftError(draft, kind)} onClick={() => setOpen(true)}>Enregistrer comme modèle</Button>;
  return (
    <section ref={show} aria-label="Enregistrer comme modèle" className="scroll-mb-24 w-full basis-full space-y-3 rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Enregistrer comme modèle</h3><Button type="button" variant="ghost" className="h-11 md:h-10" onClick={() => setOpen(false)}>Annuler</Button></div>
      {current && <Button type="button" variant="outline" className="h-11 w-full" onClick={() => { patchProspection({ templates: s.templates.map((t) => (t.id === current.id ? { ...t, ...draft } : t)) }); done(current.id, `« ${current.name} » mis à jour`); }}>Remplacer « {current.name} »</Button>}
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; const id = newId("t"); patchProspection({ templates: [...s.templates, { id, kind, name: name.trim(), ...draft }] }); done(id, `« ${name.trim()} » enregistré`); }}>
        <div className="space-y-1.5"><Label htmlFor="t-name">{current ? "Ou créer un autre modèle" : "Nom du modèle"}</Label><Input id="t-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Premier contact, gestionnaires" /></div>
        <Button type="submit" variant="outline" className="h-11 w-full" disabled={!name.trim()}>Créer ce modèle</Button>
      </form>
    </section>
  );
}
