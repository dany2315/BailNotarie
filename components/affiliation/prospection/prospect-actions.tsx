"use client";

import * as React from "react";
import { CheckCircle2, ChevronDown, Phone } from "lucide-react";
import { toast } from "sonner";
import { CopyButton } from "@/components/pro/pro-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { callProspect } from "@/lib/actions/telephony";
import { addDays, autoNext, CALL_RESULTS, callStep, canSend, contactName, eventDate, fill, isCall, logCall, logWhatsapp, longDate, sendEmail, useProspection, weekDate, whatsappUrl, workday, type CallResult, type Prospect } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { selectClass } from "./contact-form";
import { draftError, MessageEditor, Script, SaveTemplateButton, TestButton, type Draft } from "./message-editor";
import { MeetingFields, type When } from "./meeting";
import { postRecap, RecapFields, recapAddress } from "./recap";
import { Sheet, SheetFooter, useKept } from "./sheet";
import { SendingOff } from "./ui";

export type Action = "email" | "whatsapp" | "appel";

/** Les appels du jour, l'un après l'autre. */
export type CallQueue = { left: number; next: () => void };

/** Écrire, WhatsApp, appeler : les mêmes panneaux depuis la fiche et depuis « Aujourd'hui ». */
export function ProspectActions({ p, action, onClose, calls }: { p: Prospect; action: Action | null; onClose: () => void; calls?: CallQueue }) {
  const change = (v: boolean) => { if (!v) onClose(); };
  const name = contactName(p) || p.societe;
  return (<>
    <Sheet size="lg" open={action === "email"} onOpenChange={change} title={`E-mail à ${name}`} description={p.email}><EmailBody p={p} close={onClose} /></Sheet>
    <Sheet size="lg" open={action === "whatsapp"} onOpenChange={change} title={`WhatsApp à ${name}`} description={`${p.telephone}. Une seule personne à la fois.`}><WhatsAppBody p={p} close={onClose} /></Sheet>
    <Sheet open={action === "appel"} onOpenChange={change} title={`Appeler ${name}`} description={calls?.left ? `Encore ${calls.left} ${calls.left > 1 ? "appels" : "appel"} après celui-ci.` : "Notez ensuite ce que l'appel a donné."}><CallBody key={p.id} p={p} close={onClose} calls={calls} /></Sheet>
  </>);
}

function EmailBody({ p, close }: { p: Prospect; close: () => void }) {
  const s = useProspection();
  const emails = s.templates.filter((t) => t.kind === "email");
  const sent = p.history.filter((e) => e.kind === "email").length;
  const start = p.waiting ? null : emails.find((t) => t.id === ["premier", "relance1", "relance2"][Math.min(sent, 2)]) ?? emails[0] ?? null;
  const last = p.history.find((e) => e.kind === "email")?.title.split(" : ").slice(1).join(" : ");
  // Une nouvelle étape (réponse reçue, e-mail parti) repart d'un message neuf.
  const [{ templateId, draft }, keep, forget] = useKept<{ templateId: string; draft: Draft }>(`email/${p.id}/${sent}/${p.waiting ? 1 : 0}`, () => ({ templateId: start?.id ?? "", draft: start ? { subject: start.subject, body: start.body } : { subject: `Re : ${last || "Bail notarié"}`, body: "Bonjour {{prenom}},\n\n" } }));
  const setDraft = (next: Draft) => keep({ templateId, draft: next });
  const setTemplateId = (id: string) => keep({ templateId: id, draft });
  const auto = autoNext(p.id, s);
  const [busy, setBusy] = React.useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const result = await sendEmail(p.id, draft);
      if (result.success) { forget(); close(); toast.success("E-mail envoyé"); }
      else toast.error("L'e-mail n'est pas parti", { description: result.error });
    } catch { toast.error("L'e-mail n'est peut-être pas parti", { description: "La connexion a coupé. Regardez l'historique de la fiche avant de recommencer." }); }
    setBusy(false);
  };
  const people = React.useMemo(() => [p], [p]);
  return (
    <div className="min-w-0 space-y-4">
      <div className="max-w-sm space-y-1.5"><Label htmlFor="e-modele">Modèle</Label><select id="e-modele" className={selectClass} value={templateId} onChange={(e) => { const t = emails.find((x) => x.id === e.target.value); keep({ templateId: e.target.value, draft: t ? { subject: t.subject, body: t.body } : { subject: "", body: "" } }); }}><option value="">{start ? "Message vide" : "Réponse libre"}</option>{emails.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      <MessageEditor draft={draft} onChange={setDraft} people={people} />
      {auto && <p className="rounded-lg bg-muted p-3 text-sm">La relance automatique prévue le {longDate(auto.date)} sera annulée : vous prenez le relais.</p>}
      <div className="flex flex-wrap gap-2 max-md:[&>button]:flex-1"><SaveTemplateButton draft={draft} kind="email" templateId={templateId} onSaved={setTemplateId} /><TestButton draft={draft} p={p} /></div>
      {!canSend(s) && <SendingOff />}
      <SheetFooter><Button className="h-11 md:h-10" disabled={busy || !canSend(s) || !!draftError(draft)} onClick={() => void send()}>{busy ? "Envoi…" : "Envoyer l'e-mail"}</Button></SheetFooter>
    </div>
  );
}

function WhatsAppBody({ p, close }: { p: Prospect; close: () => void }) {
  const s = useProspection();
  const template = s.templates.find((t) => t.kind === "whatsapp");
  const [draft, setDraft, forget] = useKept<Draft>(`whatsapp/${p.id}`, () => ({ subject: "", body: template?.body ?? "" }));
  const people = React.useMemo(() => [p], [p]);
  return (
    <div className="min-w-0 space-y-4">
      <MessageEditor kind="whatsapp" draft={draft} onChange={setDraft} people={people} />
      <div className="flex flex-wrap gap-2"><SaveTemplateButton draft={draft} kind="whatsapp" templateId={template?.id} /></div>
      <SheetFooter><Button className="h-11 md:h-10" disabled={!!draftError(draft, "whatsapp")} onClick={() => { const text = fill(draft.body, p, s); window.open(whatsappUrl(p.telephone, text), "_blank", "noopener"); logWhatsapp(p.id, text); forget(); close(); toast.success("WhatsApp s'ouvre avec votre message", { description: "Il est noté dans l'historique. Il reste à l'envoyer." }); }}>Ouvrir WhatsApp</Button></SheetFooter>
    </div>
  );
}

const CALL = "h-12 w-full gap-2 bg-green-700 text-base text-white hover:bg-green-800";
const POST_KEY = "bn-poste";
/** Le poste de cet appareil, quand l'équipe en a plusieurs. */
export const myPost = () => { try { return localStorage.getItem(POST_KEY) ?? undefined; } catch { return undefined; } };
export const setMyPost = (post: string) => { try { localStorage.setItem(POST_KEY, post); } catch { /* navigation privée : le poste par défaut sert */ } };

/** Avec le numéro BailNotarie : notre téléphone sonne, puis la personne est appelée. Sinon, le téléphone compose. */
function CallButton({ p }: { p: Prospect }) {
  const { phone } = useProspection();
  const [busy, setBusy] = React.useState(false);
  if (!phone) return <Button asChild className={CALL}><a href={`tel:${p.telephone.replace(/\s/g, "")}`}><Phone className="size-4" />Appeler</a></Button>;
  const call = async () => {
    setBusy(true);
    const result = await callProspect(p.id, myPost()).catch(() => ({ success: false as const, error: "La connexion a coupé." }));
    if (result.success) toast.success("Votre téléphone va sonner", { description: `Décrochez : nous appelons ensuite ${contactName(p) || p.societe}.`, duration: 10_000 });
    else toast.error("L'appel n'est pas parti", { description: result.error });
    // Le temps que ça sonne : un deuxième appui ne lance pas un deuxième appel.
    setTimeout(() => setBusy(false), result.success ? 8_000 : 0);
  };
  return <Button type="button" className={CALL} disabled={busy} onClick={() => void call()}><Phone className="size-4" />{busy ? "Appel lancé…" : "Appeler"}</Button>;
}

/** Deux temps : pendant l'appel, le script et deux gros boutons ; ensuite, ce qui s'est dit. */
function CallBody({ p, close, calls }: { p: Prospect; close: () => void; calls?: CallQueue }) {
  const s = useProspection();
  const at = callStep(p.id, s);
  const after = at?.c.messages[at.step + 1];
  const script = at ? at.c.messages[at.step].body : s.templates.find((t) => t.id === "appel1")?.body ?? "";
  const before = p.history.filter((e) => ["email", "reponse", "note", "appel", "ligne"].includes(e.kind)).slice(0, 3);
  const absent = after ? (!isCall(after) && after.delay === 0 ? "l'e-mail suivant part tout seul" : "la campagne continue") : at ? "c'était la dernière étape" : p.status === "a_rappeler" ? "il reste à rappeler le prochain jour ouvré" : "relance dans 2 jours";
  const [talked, setTalked] = React.useState(false);
  const [result, setResult] = React.useState<CallResult | null>(null);
  const [note, setNote, forget] = useKept(`appel/${p.id}`, () => "");
  const [when, setWhen] = React.useState<When>({ day: workday(addDays(s.day, 1)), heure: "" });
  const [email, setEmail] = React.useState("");
  const address = recapAddress(p, email);
  const recap = result === "interesse" && !!address && canSend(s);
  const top = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { if (talked) top.current?.scrollIntoView({ block: "start" }); }, [talked]);
  const save = (outcome: CallResult) => {
    const { mail } = logCall(p.id, outcome, note, when);
    forget();
    if (outcome === "interesse" && recap) void postRecap(p, address);
    if (calls?.left) calls.next(); else close();
    toast.success(`${contactName(p) || p.societe} : ${CALL_RESULTS.find(([k]) => k === outcome)![1].toLowerCase()}`, { description: mail && canSend(s) ? (mail <= s.day ? "L'e-mail suivant part tout seul." : `Prochain e-mail le ${longDate(mail)}.`) : undefined });
  };
  if (talked) return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (result) save(result); }}>
      <div ref={top} className="scroll-mt-4" />
      <fieldset><legend className="mb-2 font-semibold">Qu&apos;est-ce que ça a donné ?</legend>
        <div className="divide-y overflow-hidden rounded-xl border bg-card">{CALL_RESULTS.filter(([k]) => k !== "absent").map(([k, l, hint]) => <label key={k} className={cn("flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 py-2 transition-colors active:bg-muted has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring", result === k ? "bg-primary/[0.07]" : "hover:bg-muted/60")}><input type="radio" name="resultat" className="sr-only" checked={result === k} onChange={() => setResult(k)} /><span><span className="block font-semibold">{l}</span><span className="block text-[13px] leading-snug text-muted-foreground">{hint}</span></span><CheckCircle2 aria-hidden className={cn("size-5 shrink-0 text-primary transition-opacity duration-150", result === k ? "opacity-100" : "opacity-0")} /></label>)}</div>
      </fieldset>
      {result === "interesse" && <RecapFields p={p} email={email} onEmail={setEmail} />}
      {result === "rappeler" && <MeetingFields value={when} onChange={setWhen} />}
      <div className="space-y-1.5"><Label htmlFor="a-note">Note, si besoin</Label><Textarea id="a-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="3 baux par mois, rappeler le matin" /></div>
      <SheetFooter><Button type="submit" className="h-12 text-base md:flex-1" disabled={!result}>{recap ? "Envoyer le récap" : result === "interesse" ? "Enregistrer sans e-mail" : "Enregistrer"}{calls?.left ? ", puis le suivant" : ""}</Button><Button type="button" variant="ghost" className="h-11 md:order-first md:h-12" onClick={() => setTalked(false)}>Revenir au script</Button></SheetFooter>
    </form>
  );
  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl bg-muted p-4"><div className="flex items-center justify-between gap-3"><p className="whitespace-nowrap text-2xl font-semibold tabular-nums tracking-tight">{p.telephone}</p><CopyButton text={p.telephone} label="Copier" done="Copié" className="h-11 md:h-10 rounded-md" /></div><CallButton p={p} /></div>
      {before.length > 0 && <ul className="space-y-1 text-sm text-muted-foreground">{before.map((e) => <li key={e.id} className="line-clamp-2 break-words">{eventDate(e)} : {e.title}{e.kind === "note" && e.text ? `, ${e.text}` : ""}</li>)}</ul>}
      {script && <details open={!!at} className="group rounded-xl border bg-card"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 font-semibold [&::-webkit-details-marker]:hidden">Ce que vous pouvez dire<ChevronDown aria-hidden className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" /></summary><div className="border-t p-4"><Script text={fill(script, p, s)} /></div></details>}
      <SheetFooter className="md:flex-col">
        <div className="grid grid-cols-2 gap-2"><Button type="button" variant="outline" className="h-12 px-2 text-base" onClick={() => save("absent")}>Pas de réponse</Button><Button type="button" className="h-12 px-2 text-base" onClick={() => setTalked(true)}>J&apos;ai eu quelqu&apos;un</Button></div>
        <p className="text-center text-[13px] text-muted-foreground">Pas de réponse : {absent}.{!!calls?.left && <> <button type="button" className="-my-3 min-h-11 px-1 font-semibold text-primary hover:underline" onClick={calls.next}>Passer au suivant</button></>}</p>
      </SheetFooter>
    </div>
  );
}
