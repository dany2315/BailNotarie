"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { cn } from "@/lib/utils";
import { decideCommission, decideSignup, exportPaidByYear } from "@/lib/actions/affiliation-admin";
import type { AdminCheck, AdminPro, AdminWithdrawal } from "@/lib/affiliation/types";
import { fold } from "@/lib/prospection/rules";
import { download } from "@/lib/prospection/store";
import { Tabs } from "./prospection/ui";
import { useRun } from "./use-run";
import { WithdrawalDialog } from "./withdrawal-dialog";

const STATUS = { actif: ["Actif", "bg-green-100 text-green-900"], verifier: ["À vérifier", "bg-amber-100 text-amber-900"], suspendu: ["Suspendu", "bg-red-100 text-red-900"], refuse: ["Refusé", "bg-slate-100 text-slate-700"] } as const;
export function ProStatus({ status }: { status: keyof typeof STATUS }) {
  return <span className={cn("inline-flex h-6 items-center whitespace-nowrap rounded-md px-2 text-xs font-semibold", STATUS[status][1])}>{STATUS[status][0]}</span>;
}
export const money = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })}\u00a0€`;

const NameCell = ({ row }: { row: AdminPro }) => <div className="flex min-w-[150px] flex-col gap-0.5"><Link href={`/interface/affiliation/${row.id}`} className="font-semibold hover:underline">{row.company}</Link><span className="text-xs text-muted-foreground">{row.contact}, {row.job.toLowerCase()}</span></div>;
const COLUMNS: Column<AdminPro>[] = [
  { id: "company", header: "Professionnel", cell: NameCell },
  { id: "status", header: "Compte", cell: ({ row }: { row: AdminPro }) => <ProStatus status={row.status} /> },
  { id: "owners", header: "Propriétaires amenés", cell: ({ row }: { row: AdminPro }) => <span className="tabular-nums">{row.owners}</span> },
  { id: "signed", header: "Baux signés", cell: ({ row }: { row: AdminPro }) => <span className="tabular-nums">{row.signed}</span> },
  { id: "due", header: "À verser", cell: ({ row }: { row: AdminPro }) => <span className={cn("tabular-nums", row.due > 0 && "font-semibold")}>{money(row.due)}</span> },
  { id: "paid", header: "Déjà versé", cell: ({ row }: { row: AdminPro }) => <span className="tabular-nums text-muted-foreground">{money(row.paid)}</span> },
];
const count = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
const MobilePro = ({ row }: { row: AdminPro }) => <div className="space-y-2"><div className="flex items-start justify-between gap-2"><NameCell row={row} /><ProStatus status={row.status} /></div><p className="text-sm">{count(row.owners, "propriétaire", "propriétaires")}, {count(row.signed, "bail signé", "baux signés")}, <strong>{money(row.due)} à verser</strong></p></div>;

export function AffiliationPage({ pros, withdrawals, checks, manage, year }: { pros: AdminPro[]; withdrawals: AdminWithdrawal[]; checks: AdminCheck[]; manage: boolean; year: number }) {
  const params = useSearchParams();
  const asked = params.get("onglet");
  const tab = manage && (asked === "retraits" || asked === "verifier") ? asked : "pros";
  const setTab = (key: string) => window.history.pushState(null, "", key === "pros" ? "/interface/affiliation" : `/interface/affiliation?onglet=${key}`);
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [size, setSize] = React.useState(10);
  // Le retrait reste affiché pendant que la fenêtre se referme.
  const [current, setCurrent] = React.useState<AdminWithdrawal | null>(null);
  const [open, setOpen] = React.useState(false);
  const opened = withdrawals.find((w) => w.id === current?.id) ?? current;
  const { busy, run } = useRun();
  const words = fold(search).split(" ").filter(Boolean);
  const rows = pros.filter((p) => { const text = fold(`${p.company} ${p.contact} ${p.email}`); return words.every((w) => text.includes(w)); });
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const at = Math.min(page, pages);
  const sum = (key: "owners" | "signed" | "due" | "paid") => pros.reduce((n, p) => n + p[key], 0);
  const tabs = [["pros", "Professionnels", pros.length], ["retraits", "Retraits à traiter", withdrawals.length], ["verifier", "À vérifier", checks.length]] as const;
  const stats = [["Propriétaires amenés", sum("owners")], ["Baux signés", sum("signed")], ["À verser", money(sum("due"))], ["Déjà versé", money(sum("paid"))]] as const;
  const save = async (y: number) => {
    try {
      const file = await exportPaidByYear(y);
      download(file.name, file.csv);
    } catch {
      toast.error("Le fichier n'a pas pu être préparé. Réessayez.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><h1 className="text-2xl font-bold sm:text-3xl">Affiliation</h1><p className="mt-1 text-sm text-muted-foreground sm:text-base">Les professionnels qui nous amènent des propriétaires, et ce que nous leur devons.</p></div>
        {manage && sum("paid") > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline" className="h-10 gap-2"><Download className="size-4" />Exporter les versements</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">{[year, year - 1].map((y) => <DropdownMenuItem key={y} className="min-h-11 md:min-h-9" onSelect={() => void save(y)}>Année {y}</DropdownMenuItem>)}</DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <dl className="grid grid-cols-2 divide-border overflow-hidden rounded-xl border bg-card lg:grid-cols-4 lg:divide-x">
        {stats.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse gap-0.5 p-4"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-2xl font-semibold tabular-nums">{value}</dd></div>
        ))}
      </dl>
      {manage && <Tabs label="Affiliation" value={tab} onChange={setTab} items={tabs.map(([key, label, n]) => [key, label, n, key !== "pros"] as const)} />}

      {tab === "pros" && (pros.length === 0 ? (
        <div className="rounded-xl border bg-card p-8 text-center"><p className="font-semibold">Aucun professionnel inscrit pour l&apos;instant</p><p className="mt-1 text-sm text-muted-foreground">Ils apparaissent ici dès qu&apos;ils créent leur compte sur la page « Devenir partenaire ».</p></div>
      ) : (
        <DataTable data={rows.slice((at - 1) * size, at * size)} columns={COLUMNS} total={rows.length} page={at} pageSize={size} totalPages={pages} searchPlaceholder="Rechercher par société, nom, e-mail..." onSearch={(v) => { setSearch(v); setPage(1); }} onPageChange={setPage} onPageSizeChange={(v) => { setSize(v); setPage(1); }} mobileCard={MobilePro} compact />
      ))}

      {tab === "retraits" && (withdrawals.length ? (
        <ul className="space-y-3">
          {withdrawals.map((w) => (
            <li key={w.id} className="flex flex-col gap-4 rounded-xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0"><p className="break-words text-lg font-semibold">{w.company}, {money(w.amount)}</p><p className="text-sm text-muted-foreground">Demandé le {w.date}. {w.beneficiary ? `Compte •••• ${w.account} déjà enregistré.` : "Premier retrait : le RIB est à vérifier."}</p>{w.problem && <p className="mt-1 text-sm font-medium text-amber-900">{w.problem}</p>}</div>
              <Button className="h-10 shrink-0" onClick={() => { setCurrent(w); setOpen(true); }}>Traiter le retrait</Button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-xl border bg-card p-8 text-center"><p className="font-semibold">Aucun retrait à traiter</p><p className="mt-1 text-sm text-muted-foreground">L&apos;équipe est prévenue à chaque nouvelle demande.</p></div>
      ))}

      {tab === "verifier" && (checks.length === 0 ? <div className="rounded-xl border bg-card p-8 text-center font-semibold">Tout est vérifié</div> : (
        <ul className="space-y-3">
          {checks.map((c) => {
            const decide = (accept: boolean) => run(() => (c.type === "commission" ? decideCommission(c.id, accept) : decideSignup(c.id, accept)), c.no ? (accept ? "Accepté" : "Refusé") : "C'est noté");
            return (
              <li key={c.id} className="rounded-xl border bg-card p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-muted-foreground">{c.kind}</p><p className="break-words text-lg font-semibold">{c.title}</p>
                    <p className="mt-1 text-sm font-medium text-amber-900">{c.reason}</p>
                    <div className="mt-3 grid max-w-lg grid-cols-2 gap-4 text-sm">{[c.left, c.right].map(([label, a, b]) => <div key={label} className="min-w-0"><p className="text-muted-foreground">{label}</p><p className="break-words font-medium">{a}</p>{b && <p className="tabular-nums">{b}</p>}</div>)}</div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {c.no && <Button variant="outline" className="h-10" disabled={busy} onClick={() => decide(false)}>{c.no}</Button>}
                    <Button className="h-10" disabled={busy} onClick={() => decide(true)}>{c.yes}</Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ))}
      <WithdrawalDialog withdrawal={opened} open={open} onOpenChange={setOpen} />
    </div>
  );
}
