"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown, Download, Mail, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { autoNext, citiesOf, contactName, daysBetween, download, eventDate, fold, getProspection, isCall, JOBS, lastAction, loadTexts, longDate, meetingDate, removeProspects, restoreProspection, searchText, setStatus, STATUS_LABELS, STATUSES, todayTasks, toCsv, useProspection, type Prospect } from "@/lib/prospection/store";
import { ficheHref, FilterChip, plural, StatusPill } from "./ui";
import { Confirm, Sheet } from "./sheet";

const Pick = React.createContext<{ ids: Set<string>; toggle: (id: string) => void }>({ ids: new Set(), toggle: () => {} });

function Check({ row }: { row: Prospect }) {
  const { ids, toggle } = React.useContext(Pick);
  return <label className="relative z-10 -m-3.5 flex size-11 cursor-pointer md:-m-2 md:size-9 items-center justify-center"><Checkbox aria-label={`Choisir ${row.societe}`} checked={ids.has(row.id)} onCheckedChange={() => toggle(row.id)} /></label>;
}
const Name = ({ row }: { row: Prospect }) => <div className="flex min-w-0 flex-col gap-0.5 whitespace-normal md:min-w-[150px]"><Link prefetch href={ficheHref(row.id)} className="break-words font-semibold hover:underline max-md:after:absolute max-md:after:-inset-3">{row.societe}</Link><span className="text-xs text-muted-foreground">{contactName(row) || "Contact inconnu"}</span></div>;
const Last = ({ row }: { row: Prospect }) => {
  const e = lastAction(row);
  return e ? <span className="block max-w-[210px] whitespace-normal text-[13px] leading-snug"><span className="line-clamp-2">{e.title}</span><span className="text-xs text-muted-foreground">{eventDate(e)}</span></span> : null;
};
/** La date de relance, avec un mot quand elle est en retard ou automatique. */
function useNext(row: Prospect) {
  const s = useProspection();
  if (row.waiting) return { text: "Il attend votre réponse", tone: "text-amber-800 font-semibold" };
  if (row.status === "a_rappeler" && row.relance) return { text: `${row.relance < s.day ? "En retard, " : ""}${meetingDate(row.relance, row.heure, s.day)}`.replace(/^./, (c) => c.toUpperCase()), tone: row.relance <= s.day ? "text-amber-800 font-semibold" : "" };
  const auto = autoNext(row.id, s);
  if (row.relance && (!auto || row.relance <= auto.date)) {
    const late = daysBetween(row.relance, s.day);
    return { text: late > 0 ? `En retard de ${plural(late, "jour")}` : late === 0 ? "Aujourd'hui" : longDate(row.relance), tone: late >= 0 ? "text-amber-800 font-semibold" : "" };
  }
  if (auto) return { text: `${longDate(auto.date)}, ${isCall(auto.campaign.messages[auto.step]) ? "appel" : "automatique"}`, tone: "" };
  return null;
}
const Next = ({ row }: { row: Prospect }) => { const n = useNext(row); return n ? <span className={cn("text-[13px]", n.tone)}>{n.text}</span> : <span className="text-muted-foreground">Aucune</span>; };
const COLUMNS: Column<Prospect>[] = [
  { id: "choix", header: "", cell: Check },
  { id: "societe", header: "Société", cell: Name },
  { id: "metier", header: "Métier", cell: ({ row }: { row: Prospect }) => <span className="text-[13px]">{row.metier}</span> },
  { id: "ville", header: "Ville", cell: ({ row }: { row: Prospect }) => <span className="text-[13px]">{row.ville || "Inconnue"}</span> },
  { id: "statut", header: "Statut", cell: ({ row }: { row: Prospect }) => <StatusPill status={row.status} /> },
  { id: "action", header: "Dernière action", cell: Last },
  { id: "relance", header: "Prochaine relance", cell: Next },
];
function MobileProspect({ row }: { row: Prospect }) {
  const e = lastAction(row);
  const n = useNext(row);
  return (
    <div className="relative flex gap-3 transition-opacity duration-150 has-[a:active]:opacity-60">
      <Check row={row} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-start justify-between gap-2"><Name row={row} /><StatusPill status={row.status} /></div>
        <p className="text-sm text-muted-foreground">{[row.metier, row.ville].filter(Boolean).join(", ")}</p>
        {e && <p className="line-clamp-2 text-sm">{e.title}, {eventDate(e)}</p>}
        {n && <p className={cn("text-sm", n.tone)}>{row.waiting ? n.text : `Relance : ${n.text.charAt(0).toLowerCase()}${n.text.slice(1)}`}</p>}
      </div>
    </div>
  );
}

export function ProspectList({ onWrite, onImport }: { onWrite: (ids: string[]) => void; onImport: () => void }) {
  const s = useProspection();
  const [search, setSearch] = React.useState("");
  const [status, setFilterStatus] = React.useState<string | null>(null);
  const [job, setJob] = React.useState<string | null>(null);
  const [city, setCity] = React.useState<string | null>(null);
  const [due, setDue] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [size, setSize] = React.useState(10);
  const [ids, setIds] = React.useState<Set<string>>(new Set());
  const [removing, setRemoving] = React.useState(false);
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const today = React.useMemo(() => { const t = todayTasks(s); return new Set([...t.replies, ...t.meetings, ...t.calls, ...t.followUps].map((x) => x.p.id)); }, [s]);
  // Prépare la recherche pendant les temps morts : la première lettre ne fait pas attendre.
  React.useEffect(() => {
    let at = 0;
    let timer: ReturnType<typeof setTimeout>;
    const work = () => { for (const end = at + 150; at < end && at < s.prospects.length; at++) searchText(s.prospects[at]); if (at < s.prospects.length) timer = setTimeout(work, 30); };
    timer = setTimeout(work, 400);
    return () => clearTimeout(timer);
  }, [s.prospects]);
  // La lettre s'affiche tout de suite, la liste suit.
  const wanted = React.useDeferredValue(search);
  const rows = React.useMemo(() => {
    const words = fold(wanted).split(" ").filter(Boolean);
    const digits = wanted.replace(/\D/g, "");
    return s.prospects.filter((p) => {
      if (status && p.status !== status) return false;
      if (job && p.metier !== job) return false;
      if (city && fold(p.ville) !== city) return false;
      if (due && !today.has(p.id)) return false;
      if (!words.length) return true;
      const { text, phone } = searchText(p);
      return words.every((w) => text.includes(w)) || (digits.length >= 4 && phone.includes(digits));
    });
  }, [s.prospects, wanted, status, job, city, due, today]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const at = Math.min(page, pages);
  const counts = React.useMemo(() => {
    const seen = new Map<string, number>();
    for (const p of s.prospects) for (const k of [`statut ${p.status}`, `metier ${p.metier}`]) seen.set(k, (seen.get(k) ?? 0) + 1);
    return seen;
  }, [s.prospects]);
  const cities = citiesOf(s.prospects);
  const chosen = React.useMemo(() => (ids.size ? s.prospects.filter((p) => ids.has(p.id)) : []), [s.prospects, ids]);
  const allIn = rows.length > 0 && ids.size >= rows.length && rows.every((p) => ids.has(p.id));
  const toggle = React.useCallback((id: string) => setIds((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; }), []);
  const context = React.useMemo(() => ({ ids, toggle }), [ids, toggle]);
  const bar = chosen.length > 0;
  // La barre de choix pousse vers le haut les boutons flottants de la page.
  React.useEffect(() => {
    if (!bar) return;
    document.documentElement.style.setProperty("--bn-dock-h", "76px");
    return () => void document.documentElement.style.removeProperty("--bn-dock-h");
  }, [bar]);
  const save = (list: Prospect[]) => { download(`prospects-${s.day}.csv`, toCsv(list, s)); toast.success(`${plural(list.length, "contact exporté", "contacts exportés")}`); };
  const move = (value: Prospect["status"]) => {
    const before = getProspection();
    const n = setStatus(chosen.map((p) => p.id), value);
    setIds(new Set());
    if (!n) return void toast.info("Aucun changement", { description: "Un inscrit ou un désinscrit garde son statut." });
    toast.success(`${plural(n, "contact")} : ${STATUS_LABELS[value]}`, { action: { label: "Annuler", onClick: () => restoreProspection(before) } });
  };

  if (!s.prospects.length) return <div className="rounded-xl border bg-card p-8 text-center"><p className="font-semibold">Aucun contact pour l&apos;instant</p><Button className="mt-4 h-11 md:h-10" onClick={onImport}>Importer des contacts</Button></div>;
  return (
    <Pick.Provider value={context}>
      <DataTable data={rows.slice((at - 1) * size, at * size)} columns={COLUMNS} total={rows.length} page={at} pageSize={size} totalPages={pages} searchPlaceholder="Société, nom, e-mail, téléphone..." onSearch={reset(setSearch)} onPageChange={setPage} onPageSizeChange={reset(setSize)} mobileCard={MobileProspect} compact
        belowSearchContent={<div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-pressed={due} onClick={() => reset(setDue)(!due)} className={cn("inline-flex h-11 md:h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium", due ? "border-primary/30 bg-primary/[0.06] font-semibold text-primary" : "border-dashed border-muted-foreground/35 text-muted-foreground hover:text-foreground")}>À relancer<span className="tabular-nums">{today.size}</span></button>
            <FilterChip label="Statut" value={status} onChange={reset(setFilterStatus)} options={STATUSES.map((x) => ({ value: x, label: STATUS_LABELS[x], count: counts.get(`statut ${x}`) ?? 0 }))} />
            <FilterChip label="Métier" value={job} onChange={reset(setJob)} options={JOBS.map((x) => ({ value: x, label: x, count: counts.get(`metier ${x}`) ?? 0 })).filter((x) => x.count)} />
            <FilterChip label="Ville" value={city} onChange={reset(setCity)} options={cities} />
          </div>
          <div className="flex min-h-11 md:min-h-9 items-center justify-between gap-3 text-sm">
            <label className="flex min-h-11 md:min-h-9 cursor-pointer items-center gap-2.5 pl-1 font-medium"><Checkbox checked={allIn} disabled={!rows.length} onCheckedChange={() => setIds((old) => { const next = new Set(old); rows.forEach((p) => (allIn ? next.delete(p.id) : next.add(p.id))); return next; })} />Tout choisir ({rows.length})</label>
            <Button variant="ghost" size="sm" className="gap-1.5" disabled={!rows.length} onClick={() => save(rows)}><Download className="size-4" />Exporter</Button>
          </div>
        </div>} />
      {bar && (
        <div role="region" aria-label="Contacts choisis" className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-40 mx-auto flex max-w-2xl items-center gap-1.5 rounded-xl border bg-background p-2 shadow-xl duration-200 animate-in fade-in slide-in-from-bottom-4 motion-reduce:slide-in-from-bottom-0">
          <Button variant="ghost" size="icon" className="size-11 md:size-10 shrink-0" aria-label="Tout décocher" onClick={() => setIds(new Set())}><X className="size-4" /></Button>
          <p className="mr-auto whitespace-nowrap text-sm font-semibold tabular-nums">{chosen.length}<span className="max-sm:sr-only"> {chosen.length > 1 ? "choisis" : "choisi"}</span></p>
          <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" className="h-11 md:h-10 gap-1 px-3">Statut<ChevronDown className="size-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{STATUSES.filter((x) => x !== "inscrit" && x !== "a_rappeler").map((x) => <DropdownMenuItem key={x} className="min-h-11 md:min-h-9" onSelect={() => move(x)}>{STATUS_LABELS[x]}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>
          <Button variant="outline" size="icon" className="size-11 md:size-10 shrink-0" aria-label="Exporter les contacts choisis" onClick={() => save(chosen)}><Download className="size-4" /></Button>
          <Button variant="outline" size="icon" className="size-11 md:size-10 shrink-0" aria-label="Supprimer les contacts choisis" onClick={() => setRemoving(true)}><Trash2 className="size-4" /></Button>
          <Button className="h-11 md:h-10 gap-2 px-3" onClick={() => onWrite(chosen.map((p) => p.id))}><Mail className="size-4" />Écrire</Button>
        </div>
      )}
      <Sheet open={removing} onOpenChange={setRemoving} title={`Supprimer ${plural(chosen.length, "contact")} ?`} description={<>Leurs notes et leur historique sont effacés. La liste « Ne plus contacter » est gardée.</>}><Confirm><Button variant="outline" onClick={() => setRemoving(false)}>Annuler</Button><Button variant="destructive" onClick={async () => { const gone = chosen.map((p) => p.id); setRemoving(false); await loadTexts(gone).catch(() => {}); const before = getProspection(); removeProspects(gone); setIds(new Set()); toast.success("Contacts supprimés", { duration: 10_000, action: { label: "Annuler", onClick: () => restoreProspection(before) } }); }}>Supprimer</Button></Confirm></Sheet>
    </Pick.Provider>
  );
}
