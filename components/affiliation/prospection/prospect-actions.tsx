"use client";

import * as React from "react";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { CopyButton } from "@/components/pro/pro-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addDays, autoNext, CALL_RESULTS, canSend, contactName, fill, logCall, logWhatsapp, longDate, sendEmail, useProspection, weekDate, whatsappUrl, workday, type CallResult, type Prospect } from "@/lib/prospection/store";
import { cn } from "@/lib/utils";
import { selectClass } from "./contact-form";
import { draftError, MessageEditor, SaveTemplateButton, TestButton, type Draft } from "./message-editor";
import { Sheet, SheetFooter, useKept } from "./sheet";
import { SendingOff } from "./ui";

export type Action = "email" | "whatsapp" | "appel";

/** Écrire, WhatsApp, appeler : les mêmes panneaux depuis la fiche et depuis « Aujourd'hui ». */
export function ProspectActions({ p, action, onClose }: { p: Prospect; action: Action | null; onClose: () => void }) {
  const change = (v: boolean) => { if (!v) onClose(); };
  const name = contactName(p) || p.societe;
  return (<>
    <Sheet size="lg" open={action === "email"} onOpenChange={change} title={`E-mail à ${name}`} description={p.email}><EmailBody p={p} close={onClose} /></Sheet>
    <Sheet size="lg" open={action === "whatsapp"} onOpenChange={change} title={`WhatsApp à ${name}`} description={`${p.telephone}. Une seule personne à la fois.`}><WhatsAppBody p={p} close={onClose} /></Sheet>
    <Sheet open={action === "appel"} onOpenChange={change} title={`Appeler ${name}`} description="Notez ensuite ce que l'appel a donné."><CallBody p={p} close={onClose} /></Sheet>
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

function CallBody({ p, close }: { p: Prospect; close: () => void }) {
  const s = useProspection();
  const [result, setResult] = React.useState<CallResult | null>(null);
  const [note, setNote, forget] = useKept(`appel/${p.id}`, () => "");
  const [when, setWhen] = React.useState(workday(addDays(s.day, 1)));
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!result) return; logCall(p.id, result, note, when); forget(); close(); toast.success("Appel enregistré"); }}>
      <div className="flex items-center justify-between gap-3 rounded-lg bg-muted p-4"><p className="text-xl font-semibold tabular-nums">{p.telephone}</p><CopyButton text={p.telephone} label="Copier" done="Copié" className="h-11 md:h-10 rounded-md" /></div>
      <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium">Résultat</legend>
        <div className="grid grid-cols-2 gap-2">{CALL_RESULTS.map(([k, l, hint]) => <label key={k} className={cn("flex min-h-16 cursor-pointer flex-col justify-center rounded-lg border px-3 py-2 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", result === k ? "border-primary bg-primary/[0.06]" : "hover:bg-muted")}><input type="radio" name="resultat" className="sr-only" checked={result === k} onChange={() => setResult(k)} /><span className="flex items-center justify-between font-semibold">{l}{result === k && <CheckCircle2 className="size-4 text-primary" />}</span><span className="text-xs leading-snug text-muted-foreground">{hint}</span></label>)}</div>
      </fieldset>
      {result === "rappeler" && <div className="space-y-1.5"><Label htmlFor="a-jour">Rappeler le</Label><Input id="a-jour" type="date" required min={s.day} value={when} onChange={(e) => setWhen(e.target.value)} />{when && <p className="text-[13px] text-muted-foreground">{weekDate(when)}</p>}</div>}
      <div className="space-y-1.5"><Label htmlFor="a-note">Note</Label><Textarea id="a-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <SheetFooter><Button type="submit" className="h-11 md:w-full" disabled={!result}>Enregistrer l&apos;appel</Button></SheetFooter>
    </form>
  );
}
