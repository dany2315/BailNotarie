"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Mail, Phone, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { attachOwner, setAffiliateRates, setAffiliateSuspended } from "@/lib/actions/affiliation-admin";
import { MONEY_LABELS, STEP_LABELS, type AdminPro, type AdminWithdrawal, type ProData } from "@/lib/affiliation/types";
import { money, ProStatus } from "./affiliation-page";
import { useRun } from "./use-run";
import { FileLink, WithdrawalDialog } from "./withdrawal-dialog";

export type ProLog = { id: string; action: string; detail: string | null; actor: string | null; date: string };

export function ProFiche({ data, status, reason, since, terms, withdrawal, logs, manage }: { data: ProData; status: AdminPro["status"]; reason: string | null; since: string; terms: string; withdrawal: AdminWithdrawal | null; logs: ProLog[]; manage: boolean }) {
  const { pro, owners } = data;
  const [open, setOpen] = React.useState<"retrait" | "tarif" | "rattacher" | "suspendre" | null>(null);
  const [rates, setRates] = React.useState(data.rates);
  React.useEffect(() => setRates(data.rates), [data.rates]);
  const [email, setEmail] = React.useState("");
  const { busy, run } = useRun();
  const close = (v: boolean) => !v && setOpen(null);
  // Le retrait reste affiché pendant que la fenêtre se referme.
  const last = React.useRef(withdrawal);
  if (withdrawal) last.current = withdrawal;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link href="/interface/affiliation" className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline"><ArrowLeft className="size-4" />Affiliation</Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><div className="flex flex-wrap items-center gap-2.5"><h1 className="text-2xl font-bold sm:text-3xl">{pro.company}</h1><ProStatus status={status} /></div><p className="mt-1 text-sm text-muted-foreground sm:text-base">{pro.firstName} {pro.lastName}, {pro.job.toLowerCase()}, inscrit le {since}</p></div>
          {manage && <div className="flex flex-wrap gap-2">
            {status !== "refuse" && <Button variant="outline" className="h-10" disabled={busy} onClick={() => (status === "suspendu" ? void run(() => setAffiliateSuspended(pro.id, false), "Compte réactivé") : setOpen("suspendre"))}>{status === "suspendu" ? "Réactiver" : "Suspendre"}</Button>}
            <Button variant="outline" className="h-10 gap-2" disabled={status === "refuse"} onClick={() => setOpen("rattacher")}><UserPlus className="size-4" />Rattacher un propriétaire</Button>
            {withdrawal && <Button className="h-10" onClick={() => setOpen("retrait")}>Traiter le retrait de {money(withdrawal.amount)}</Button>}
          </div>}
        </div>
        {status === "verifier" && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{reason ?? "Société à vérifier."} <Link href="/interface/affiliation?onglet=verifier" className="font-semibold underline">Vérifier l&apos;inscription</Link></p>}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="rounded-xl border bg-card p-5">
          <h2 className="font-semibold">Argent</h2>
          <dl className="mt-3 grid grid-cols-3 gap-4">{([["À verser", data.balance + data.requested], ["Déjà versé", data.paid], ["À venir", data.coming]] as const).map(([l, v]) => <div key={l} className="flex flex-col-reverse"><dt className="text-sm text-muted-foreground">{l}</dt><dd className="text-2xl font-semibold tabular-nums">{money(v)}</dd></div>)}</dl>
          <div className="mt-4 flex items-center justify-between gap-3 border-t pt-3 text-sm"><p>Habitation {money(data.rates.habitation)}, puis {money(data.rates.palier)} dès le 11e. Commercial {money(data.rates.commercial)}.</p>{manage && <Button variant="ghost" size="sm" onClick={() => setOpen("tarif")}>Changer</Button>}</div>
        </div>
        <div className="rounded-xl border bg-card p-5 text-sm">
          <h2 className="text-base font-semibold">Contact</h2>
          <p className="mt-3 flex items-center gap-2 break-all"><Mail className="size-4 shrink-0 text-muted-foreground" />{pro.email}</p>
          <p className="mt-2 flex items-center gap-2"><Phone className="size-4 text-muted-foreground" />{pro.phone}</p><p className="mt-3 text-muted-foreground">SIRET {pro.siret}{pro.address && <><br />{pro.address}</>}<br />Lien <a href={pro.url} target="_blank" rel="noopener" className="break-all font-medium text-foreground underline-offset-2 hover:underline">{pro.link}</a>, ouvert {pro.opens} fois<br />{terms}{data.beneficiary && <><br />Compte •••• {data.account} enregistré</>}</p>
        </div>
      </div>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Propriétaires amenés</h2>
        {owners.length ? (
          <div className="overflow-x-auto rounded-md border"><Table>
            <TableHeader><TableRow><TableHead>Propriétaire</TableHead><TableHead>Étape</TableHead><TableHead>Baux</TableHead><TableHead className="text-right">Commission</TableHead></TableRow></TableHeader>
            <TableBody>{owners.map((o) => <TableRow key={o.id}>
              <TableCell>{!o.clientId ? <p className="font-medium">{o.name}</p> : <Link href={`/interface/clients/${o.clientId}`} className="inline-flex min-h-8 items-center font-medium text-primary hover:underline">{o.name}</Link>}<p className="text-xs text-muted-foreground">{o.email || "Invité par WhatsApp"}</p></TableCell>
              <TableCell>{STEP_LABELS[o.step]}</TableCell>
              <TableCell>{o.leases.length || <span className="text-muted-foreground">Aucun</span>}</TableCell>
              <TableCell className="text-right">{o.leases.length ? <><p className="font-semibold tabular-nums">{money(o.leases.reduce((n, l) => n + (l.money === "annule" ? 0 : l.amount), 0))}</p><p className="text-xs text-muted-foreground">{Array.from(new Set(o.leases.map((l) => MONEY_LABELS[l.money]))).join(", ")}</p></> : <span className="text-muted-foreground">{money(0)}</span>}</TableCell>
            </TableRow>)}</TableBody>
          </Table></div>
        ) : <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">Aucun propriétaire pour l&apos;instant.</p>}
      </section>
      {data.withdrawals.length > 0 && <section className="space-y-3">
        <h2 className="text-lg font-semibold">Retraits et factures</h2>
        <ul className="divide-y rounded-xl border bg-card text-sm">{data.withdrawals.map((w) => <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0"><p className="font-medium tabular-nums">{money(w.amount)}</p><p className="break-words text-muted-foreground">{w.status === "verse" ? `Versé le ${w.date}, compte •••• ${w.account}` : w.status === "refuse" ? `Refusé le ${w.date} : ${w.reason}` : `Demandé le ${w.date}, à traiter`}</p></div>
          {manage && w.invoiceName && <FileLink id={w.id} name={w.invoiceName} />}
        </li>)}</ul>
      </section>}
      {logs.length > 0 && <section className="space-y-3">
        <h2 className="text-lg font-semibold">Historique</h2>
        <ol className="divide-y rounded-xl border bg-card text-sm">{logs.map((l) => <li key={l.id} className="flex flex-col gap-0.5 p-4 sm:flex-row sm:justify-between sm:gap-4"><div className="min-w-0"><p className="font-medium">{l.action}</p>{l.detail && <p className="break-words text-muted-foreground">{l.detail}</p>}</div><p className="shrink-0 text-muted-foreground">{[l.actor, l.date].filter(Boolean).join(", ")}</p></li>)}</ol>
      </section>}

      <WithdrawalDialog withdrawal={last.current} open={open === "retrait"} onOpenChange={close} />
      <Dialog open={open === "tarif"} onOpenChange={close}><DialogContent className="sm:max-w-md"><DialogHeader><DialogTitle>Tarif de {pro.company}</DialogTitle><DialogDescription>Vaut pour les prochains baux signés. Les gains déjà acquis ne changent pas.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => setAffiliateRates(pro.id, rates), "Tarif enregistré", () => setOpen(null)); }}>
          {([["habitation", "Bail d'habitation"], ["palier", "Bail d'habitation, à partir du 11e"], ["commercial", "Bail commercial"]] as const).map(([k, l]) => <div key={k} className="flex items-center justify-between gap-4"><Label htmlFor={k}>{l}</Label><div className="flex items-center gap-2"><Input id={k} type="number" min={0} max={1000} step="0.01" required value={rates[k]} onChange={(e) => setRates({ ...rates, [k]: Number(e.target.value) })} className="w-24 text-right" />€</div></div>)}
          <div className="flex justify-end"><Button type="submit" disabled={busy}>Enregistrer le tarif</Button></div>
        </form></DialogContent></Dialog>
      <Dialog open={open === "rattacher"} onOpenChange={close}><DialogContent className="sm:max-w-md"><DialogHeader><DialogTitle>Rattacher un propriétaire</DialogTitle><DialogDescription>Pour un propriétaire venu grâce à {pro.company}, sans passer par son lien. Ses baux déjà signés comptent aussi.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => attachOwner(pro.id, email), "Propriétaire rattaché", () => { setEmail(""); setOpen(null); }); }}>
          <div className="space-y-1.5"><Label htmlFor="r-mail">E-mail du propriétaire</Label><Input id="r-mail" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div><div className="flex justify-end"><Button type="submit" disabled={busy}>Rattacher</Button></div>
        </form></DialogContent></Dialog>
      <Dialog open={open === "suspendre"} onOpenChange={close}><DialogContent className="sm:max-w-md"><DialogHeader><DialogTitle>Suspendre {pro.company} ?</DialogTitle><DialogDescription>Son lien ne marche plus et ses retraits sont bloqués. Vous pouvez le réactiver à tout moment.</DialogDescription></DialogHeader><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(null)}>Annuler</Button><Button variant="destructive" disabled={busy} onClick={() => void run(() => setAffiliateSuspended(pro.id, true), "Compte suspendu", () => setOpen(null))}>Suspendre</Button></div></DialogContent></Dialog>
    </div>
  );
}
