"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { canSend, cleanEmail, contactName, editProspect, fill, recapOf, sendRecap, setStatus, useProspection, type Prospect } from "@/lib/prospection/store";
import { Sheet, SheetFooter } from "./sheet";
import { SendingOff } from "./ui";

/** Adresse où part le récap : celle de la fiche, ou celle que la personne vient de donner. */
export const recapAddress = (p: Prospect, typed: string) => p.email || cleanEmail(typed);

/** L'e-mail part en arrière-plan : l'équipe passe déjà à la suite. */
export async function postRecap(p: Prospect, address: string) {
  const name = contactName(p) || p.societe;
  if (!p.email) editProspect(p.id, { email: address });
  const result = await sendRecap(p.id).catch(() => ({ success: false as const, error: "La connexion a coupé. Regardez l'historique de la fiche avant de recommencer." }));
  if (result.success) toast.success(`Récap envoyé à ${name}`, { description: "Dès son inscription, il passe tout seul en « Inscrit »." });
  else toast.error(`Le récap de ${name} n'est pas parti`, { description: `${result.error} Vous pouvez l'envoyer depuis sa fiche, bouton E-mail.`, duration: 15_000 });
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
  return <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }} title={`${contactName(p) || p.societe} est intéressé`} description="Envoyez-lui le récap et le lien pour créer son compte."><RecapForm p={p} close={onClose} /></Sheet>;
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
