"use client";

import * as React from "react";
import { Check, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { markWithdrawalPaid, refuseWithdrawal, registerBeneficiary } from "@/lib/actions/affiliation-admin";
import type { AdminWithdrawal } from "@/lib/affiliation/types";
import { CopyButton } from "@/components/pro/pro-ui";
import { money } from "./affiliation-page";
import { useRun } from "./use-run";

function Line({ n, done, title, children }: { n: number; done: boolean; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", done ? "bg-green-600 text-white" : "bg-muted text-foreground")}>{done ? <Check className="size-3.5" strokeWidth={3} /> : n}</span>
      <div className="min-w-0 flex-1 space-y-2"><p className="font-semibold">{title}</p>{children}</div>
    </li>
  );
}

export function FileLink({ id, rib, name }: { id: string; rib?: boolean; name: string }) {
  return <a href={`/interface/affiliation/fichier/${id}${rib ? "?type=rib" : ""}`} target="_blank" rel="noopener" className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted"><FileText className="size-4 shrink-0 text-muted-foreground" /><span className="truncate">{name}</span></a>;
}

export function WithdrawalDialog({ withdrawal: w, open, onOpenChange }: { withdrawal: AdminWithdrawal | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [refusing, setRefusing] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const { busy, run } = useRun();
  if (!w) return null;
  const amount = money(w.amount);
  const close = () => { onOpenChange(false); setRefusing(false); setReason(""); };
  return (
    <Dialog open={open} onOpenChange={(v) => (v ? onOpenChange(true) : close())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>Retrait de {amount}</DialogTitle><DialogDescription>{w.company}, demandé le {w.date}</DialogDescription></DialogHeader>
        {refusing ? (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!reason.trim()) return; void run(() => refuseWithdrawal(w.id, reason.trim()), "Retrait refusé. Le professionnel reçoit le motif par e-mail.", close); }}>
            <div className="space-y-1.5"><Label htmlFor="motif">Motif, envoyé au professionnel</Label><Textarea id="motif" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Le nom sur le RIB n'est pas celui de la société." rows={3} /></div>
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setRefusing(false)}>Annuler</Button><Button type="submit" variant="destructive" disabled={busy || !reason.trim()}>Refuser le retrait</Button></div>
          </form>
        ) : (<>
          {w.problem && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm font-medium text-amber-900">{w.problem}</p>}
          <ol className="space-y-5 text-sm">
            <Line n={1} done={false} title="Regardez la facture"><FileLink id={w.id} name={w.invoiceName} /></Line>
            <Line n={2} done={w.beneficiary} title={w.beneficiary ? "Bénéficiaire enregistré dans votre banque" : "Enregistrez le bénéficiaire dans votre banque"}>
              {w.beneficiary ? <p className="text-muted-foreground">Compte •••• {w.account}. L&apos;IBAN complet et le RIB sont effacés.</p> : (<>
                {w.ribName && <FileLink id={w.id} rib name={w.ribName} />}
                <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5 rounded-lg bg-muted p-3"><dt className="text-muted-foreground">Société</dt><dd className="font-medium">{w.company}</dd><dt className="text-muted-foreground">Nom sur le RIB</dt><dd className="font-medium">À comparer avec le fichier</dd><dt className="text-muted-foreground">IBAN</dt><dd className="break-all font-mono font-medium">{w.iban || "Illisible : ouvrez le RIB"}</dd></dl>
                <div className="flex flex-wrap gap-2">{w.iban && <CopyButton text={w.iban} label="Copier l'IBAN" done="IBAN copié" className="h-10 rounded-md" />}<Button type="button" className="h-10" disabled={busy} onClick={() => void run(() => registerBeneficiary(w.id), "IBAN complet et RIB effacés")}>Bénéficiaire enregistré</Button></div>
              </>)}
            </Line>
            <Line n={3} done={false} title={`Faites le virement de ${amount}`}><p className="text-muted-foreground">Depuis votre banque, puis revenez ici.</p></Line>
          </ol>
          <div className="flex justify-between gap-2 border-t pt-4"><Button variant="outline" disabled={busy} onClick={() => setRefusing(true)}>Refuser</Button><Button disabled={busy || !w.beneficiary || !!w.problem} onClick={() => void run(() => markWithdrawalPaid(w.id), `${amount} marqués comme versés`, close)}>Marquer versé</Button></div>
        </>)}
      </DialogContent>
    </Dialog>
  );
}
