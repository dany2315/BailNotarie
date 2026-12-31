"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { canSend, cleanEmail, displayName, editProspect, fill, nudgeOf, recapOf, sendEmail, sendNudge, sendRecap, setStatus, shareMail, useProspection, type Prospect } from "@/lib/prospection/store";
import type { Queue } from "./call-sheet";
import { draftError, MessageEditor, PreviewCard } from "./message-editor";
import { Sheet, SheetFooter } from "./sheet";
import { SendingOff } from "./ui";

/** Adresse où part le récap : celle de la fiche, ou celle que la personne vient de donner. */
export const recapAddress = (p: Prospect, typed: string) => p.email || cleanEmail(typed);

/** L'e-mail part en arrière-plan : l'équipe passe déjà à la suite. */
export async function postRecap(p: Prospect, address: string) {
  const name = displayName(p);
  if (!p.email) editProspect(p.id, { email: address });
  const result = await sendRecap(p.id).catch(() => ({ success: false as const, error: "La connexion a coupé. Regardez l'historique de la fiche avant de recommencer." }));
  if (result.success) toast.success(`Récap envoyé à ${name}`, { description: "Dès son inscription, il passe tout seul en « Inscrit »." });
  else toast.error(`Le récap de ${name} n'est pas parti`, { description: `${result.error} Vous pouvez le renvoyer depuis sa fiche.`, duration: 15_000 });
}

export function RecapFields({ p, email, onEmail }: { p: Prospect; email: string; onEmail: (v: string) => void }) {
  const s = useProspection();
  const id = React.useId();
  const mail = recapOf(s);
  if (!canSend(s)) return <SendingOff />;
  return (
    <div className="space-y-3">
      {p.email ? <p className="text-sm">Le récap part à <span className="break-all font-semibold">{p.email}</span></p>
        : <div className="space-y-1.5"><Label htmlFor={id}>Son adresse e-mail</Label><Input id={id} type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => onEmail(e.target.value)} placeholder="camille@agence.fr" className="h-11" /><p className="text-[13px] text-muted-foreground">Demandez-la-lui : elle s&apos;ajoute à sa fiche.</p></div>}
      <details className="group rounded-xl border bg-card"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 font-semibold [&::-webkit-details-marker]:hidden">Voir l&apos;e-mail<ChevronDown aria-hidden className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" /></summary><div className="space-y-2 border-t p-4 text-sm"><p className="break-words font-semibold">{fill(mail.subject, p, s)}</p><p className="whitespace-pre-line break-words leading-relaxed">{fill(mail.body, p, s)}</p></div></details>
    </div>
  );
}

/** « Intéressé » choisi dans la fiche ou depuis une réponse : le récap est proposé tout de suite. */
export function RecapSheet({ p, open, onClose }: { p: Prospect; open: boolean; onClose: () => void }) {
  return <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }} title={`${displayName(p)} est intéressé`} description="Envoyez-lui le récap et le lien pour créer son compte."><RecapForm p={p} close={onClose} /></Sheet>;
}
function RecapForm({ p, close }: { p: Prospect; close: () => void }) {
  const s = useProspection();
  const [email, setEmail] = React.useState("");
  const address = recapAddress(p, email);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setStatus([p.id], "interesse"); close(); void postRecap(p, address); }}>
      <RecapFields p={p} email={email} onEmail={setEmail} />
      <SheetFooter className="md:flex-row-reverse md:justify-start"><Button type="submit" className="h-12 text-base" disabled={!address || !canSend(s)}>Envoyer le récap</Button><Button type="button" variant="ghost" className="h-11 md:h-12" onClick={() => { setStatus([p.id], "interesse"); close(); toast.success("Marqué intéressé, sans e-mail"); }}>Marquer sans écrire</Button></SheetFooter>
    </form>
  );
}

/** Il a déjà dit oui : on lui renvoie seulement son lien. */
export function LinkSheet({ p, open, onClose }: { p: Prospect; open: boolean; onClose: () => void }) {
  return <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }} title="Renvoyer le lien d'inscription" description="Son compte s'ouvre avec ses informations déjà remplies."><LinkForm p={p} close={onClose} /></Sheet>;
}
function LinkForm({ p, close }: { p: Prospect; close: () => void }) {
  const s = useProspection();
  const [email, setEmail] = React.useState("");
  const address = recapAddress(p, email);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); close(); void postRecap(p, address); }}>
      <RecapFields p={p} email={email} onEmail={setEmail} />
      <SheetFooter><Button type="submit" className="h-12 text-base" disabled={!address || !canSend(s)}>Envoyer</Button></SheetFooter>
    </form>
  );
}

/** Une semaine après son oui, toujours pas inscrit : l'e-mail est prêt, on le lit, on l'envoie. */
export function NudgeSheet({ p, open, onClose, queue }: { p: Prospect; open: boolean; onClose: () => void; queue?: Queue }) {
  return <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }} title={`Relancer ${displayName(p)}`} description={`Pas encore inscrit. L'e-mail part à ${p.email}`}><NudgeForm key={p.id} p={p} close={onClose} queue={queue} /></Sheet>;
}
function NudgeForm({ p, close, queue }: { p: Prospect; close: () => void; queue?: Queue }) {
  const s = useProspection();
  const [draft, setDraft] = React.useState(() => { const { subject, body } = nudgeOf(s); return { subject, body }; });
  const [editing, setEditing] = React.useState(false);
  const send = async () => {
    const name = displayName(p);
    if (queue?.left) queue.next(); else { queue?.next(); close(); }
    const result = await sendNudge(p.id, draft);
    if (result.success) toast.success(`Relance envoyée à ${name}`, { description: "Sans inscription, il revient dans une semaine." });
    else toast.error(`La relance de ${name} n'est pas partie`, { description: result.error, duration: 15_000 });
  };
  if (!canSend(s)) return <SendingOff />;
  return (
    <div className="space-y-4">
      {editing ? <MessageEditor draft={draft} onChange={(d) => setDraft({ subject: d.subject, body: d.body })} people={[p]} /> : <PreviewCard draft={draft} people={[p]} />}
      <SheetFooter className="md:flex-row-reverse md:justify-start">
        <Button className="h-12 text-base" disabled={!!draftError(draft, "email")} onClick={() => void send()}>Envoyer la relance{queue?.left ? ", puis le suivant" : ""}</Button>
        <div className="flex gap-2 [&>button]:h-11 [&>button]:flex-1 md:[&>button]:h-12"><Button variant="ghost" onClick={() => setEditing(!editing)}>{editing ? "Voir l'e-mail" : "Modifier"}</Button>{!!queue?.left && <Button variant="ghost" onClick={queue.next}>Passer, encore {queue.left} après</Button>}</div>
      </SheetFooter>
    </div>
  );
}

/** Au partenaire inscrit : le lien à donner à ses propriétaires. */
export function ShareSheet({ p, link, open, onClose }: { p: Prospect; link: string; open: boolean; onClose: () => void }) {
  const s = useProspection();
  const mail = shareMail(link);
  const send = async () => {
    onClose();
    const result = await sendEmail(p.id, mail).catch(() => ({ success: false as const, error: "La connexion a coupé. Regardez l'historique avant de recommencer." }));
    if (result.success) toast.success(`Son lien est envoyé à ${displayName(p)}`);
    else toast.error("L'e-mail n'est pas parti", { description: result.error });
  };
  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }} title="Envoyer son lien à partager" description={`À ${p.email}`}>
      <div className="space-y-4">
        {canSend(s) ? <div className="space-y-2 rounded-xl border bg-card p-4 text-sm"><p className="font-semibold">{mail.subject}</p><p className="whitespace-pre-line break-words leading-relaxed">{fill(mail.body, p, s)}</p></div> : <SendingOff />}
        <SheetFooter><Button className="h-12 text-base" disabled={!link || !canSend(s)} onClick={() => void send()}>Envoyer</Button></SheetFooter>
      </div>
    </Sheet>
  );
}
