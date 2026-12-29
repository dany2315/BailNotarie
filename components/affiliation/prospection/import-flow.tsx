"use client";

import * as React from "react";
import Link from "next/link";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { classify, contactName, decode, download, FIELDS, guessMapping, importLines, longDate, looksLikeHeader, MODEL_CSV, parseTable, useProspection, type Field, type ImportLine } from "@/lib/prospection/store";
import { selectClass } from "./contact-form";
import { BackLink, ficheHref, plural, StepLine, Tabs } from "./ui";

type Table = { name: string; rows: string[][]; header: boolean; mapping: Array<Field | ""> };
const KINDS = [["nouveau", "Nouveaux"], ["doublon", "Doublons"], ["incomplet", "Incomplets"], ["bloque", "Ne plus contacter"]] as const;
const SHOWN = 50;

export function ImportFlow({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  // Figé au moment d'importer, pour ne pas revoir ses propres ajouts comme des doublons.
  const live = useProspection();
  const [frozen, setFrozen] = React.useState<typeof live | null>(null);
  const s = frozen ?? live;
  const [table, setTable] = React.useState<Table | null>(null);
  const [error, setError] = React.useState("");
  const [pasted, setPasted] = React.useState("");
  const [over, setOver] = React.useState(false);
  const [source, setSource] = React.useState("");
  const [complete, setComplete] = React.useState(true);
  const input = React.useRef<HTMLInputElement>(null);

  const read = (text: string, name: string) => {
    const rows = parseTable(text);
    const header = rows.length > 0 && looksLikeHeader(rows[0]);
    if (rows.length < (header ? 2 : 1)) return setError(header ? "Il y a les titres, mais aucun contact dessous." : "Il n'y a aucune ligne à lire.");
    if (rows.length > 10_001) return setError("10 000 lignes au maximum par import. Coupez le fichier en deux.");
    setError("");
    setTable({ name, rows, header, mapping: guessMapping(rows, header) });
    window.scrollTo({ top: 0 });
  };
  const file = async (f?: File) => {
    if (!f) return;
    if (/\.(xlsx?|ods|numbers)$/i.test(f.name)) return setError("Ce fichier est un tableur. Enregistrez-le en CSV, ou copiez ses lignes et collez-les plus bas.");
    if (f.size > 5_000_000) return setError("Ce fichier dépasse 5 Mo.");
    const text = decode(await f.arrayBuffer());
    if (text.includes("\u0000")) return setError("Ce fichier n'est pas un CSV.");
    read(text, f.name);
  };
  const hasSource = !!table?.mapping.includes("source");
  const lines = React.useMemo(() => (table ? classify(table.rows, table.header, table.mapping, source.trim(), s) : []), [table, source, s]);
  const noSource = lines.filter((l) => l.kind === "nouveau" && !l.contact.source).length;
  const fresh = lines.filter((l) => l.kind === "nouveau").length;
  const run = () => {
    if (frozen) return;
    setFrozen(live);
    const { added, completed } = importLines(lines, complete);
    toast.success(`${plural(added, "contact ajouté", "contacts ajoutés")}`, completed ? { description: `${plural(completed, "fiche complétée", "fiches complétées")}.` } : undefined);
    onDone();
  };

  return (
    <div className="space-y-6 pb-16">
      <div className="space-y-3"><BackLink onClick={() => (table ? setTable(null) : onBack())}>{table ? "Choisir un autre fichier" : "Contacts"}</BackLink><h1 className="text-2xl font-bold sm:text-3xl">Importer des contacts</h1><StepLine steps={["Fichier", "Vérification"]} current={table ? 1 : 0} /></div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-900">{error}</p>}
      {!table ? (<>
        <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void file(e.dataTransfer.files[0]); }} className={cn("flex flex-col items-center gap-3 rounded-xl border-2 border-dashed p-8 text-center transition-colors", over ? "border-primary bg-primary/[0.06]" : "bg-card")}>
          <FileUp className="size-7 text-muted-foreground" />
          <div><p className="font-semibold"><span className="hidden sm:inline">Déposez votre fichier CSV ici</span><span className="sm:hidden">Votre fichier CSV</span></p><p className="mt-0.5 text-sm text-muted-foreground">Vous vérifiez tout avant l&apos;ajout.</p></div>
          <Button className="h-11" onClick={() => input.current?.click()}>Choisir un fichier</Button>
          <input ref={input} type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" className="sr-only" tabIndex={-1} aria-label="Fichier CSV" onChange={(e) => { void file(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" onClick={() => download("modele-prospects.csv", MODEL_CSV)} className="min-h-11 md:min-h-10 text-sm font-semibold text-primary hover:underline">Télécharger le modèle</button>
        </div>
        <form className="space-y-2 rounded-xl border bg-card p-5" onSubmit={(e) => { e.preventDefault(); read(pasted, "Lignes collées"); }}>
          <Label htmlFor="i-coller" className="text-base font-semibold">Ou coller des lignes</Label>
          <p className="text-sm text-muted-foreground">Copiez-les depuis Excel, Google Sheets ou Numbers, puis collez-les ici.</p>
          <Textarea id="i-coller" value={pasted} onChange={(e) => setPasted(e.target.value)} className="max-h-60 min-h-28 font-mono text-[13px] [field-sizing:fixed]" />
          <Button type="submit" variant="outline" className="h-11 md:h-10" disabled={!pasted.trim()}>Lire ces lignes</Button>
        </form>
        {s.blocked.length > 0 && <details className="text-sm"><summary className="inline-flex min-h-11 md:min-h-10 cursor-pointer items-center font-semibold text-primary">Ne plus contacter : {plural(s.blocked.length, "personne")}</summary><p className="text-muted-foreground">Ces personnes ne seront jamais importées, même si leur fiche est supprimée.</p><ul className="mt-2 space-y-1.5">{s.blocked.map((b, i) => <li key={i} className="break-words">{[b.societe, b.ville, b.email].filter(Boolean).join(", ")}<span className="text-muted-foreground">, depuis le {longDate(b.at)}</span></li>)}</ul></details>}
      </>) : (<>
        <Result lines={lines} />
        <Mapping table={table} onChange={setTable} />
        {!hasSource && <div className="space-y-1.5 rounded-xl border bg-card p-5"><Label htmlFor="i-source" className="text-base font-semibold">D&apos;où viennent ces contacts ?</Label><p className="text-sm text-muted-foreground">C&apos;est écrit en bas de chaque e-mail, comme la loi le demande.</p><Input id="i-source" value={source} onChange={(e) => setSource(e.target.value)} placeholder="Annuaire public des agences" list="i-sources" /><datalist id="i-sources"><option value="Site de la société" /><option value="Annuaire public" /><option value="Rencontre au salon" /></datalist></div>}
        {hasSource && noSource > 0 && <div className="space-y-1.5 rounded-xl border bg-card p-5"><Label htmlFor="i-source">{plural(noSource, "contact n'a", "contacts n'ont")} pas de source. Écrire à la place :</Label><Input id="i-source" value={source} onChange={(e) => setSource(e.target.value)} placeholder="Annuaire public des agences" /></div>}
        {lines.some((l) => l.existing) && <label className="flex min-h-11 md:min-h-10 cursor-pointer items-start gap-2.5 text-sm"><Checkbox className="mt-0.5" checked={complete} onCheckedChange={(v) => setComplete(v === true)} /><span><span className="font-medium">Compléter les fiches déjà dans la liste</span><span className="block text-muted-foreground">Seules les cases vides sont remplies. Rien n&apos;est remplacé.</span></span></label>}
        <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-end">{noSource > 0 && <p className="text-sm font-medium text-amber-800">Dites d&apos;abord d&apos;où viennent ces contacts.</p>}<Button className="h-11" disabled={noSource > 0 || (!fresh && !(complete && lines.some((l) => l.existing)))} onClick={run}>{fresh ? `Ajouter ${plural(fresh, "contact")}` : "Compléter les fiches"}</Button></div>
      </>)}
    </div>
  );
}

function Result({ lines }: { lines: ImportLine[] }) {
  const [kind, setKind] = React.useState<ImportLine["kind"]>("nouveau");
  const rows = lines.filter((l) => l.kind === kind);
  return (
    <section className="space-y-3">
      <Tabs label="Lignes lues" value={kind} onChange={setKind} items={KINDS.map(([k, l]) => [k, l, lines.filter((x) => x.kind === k).length] as const)} />
      <ul className="divide-y rounded-xl border bg-card">
        {rows.slice(0, SHOWN).map((l) => (
          <li key={l.line} className="flex flex-col gap-1 p-4 text-sm sm:flex-row sm:justify-between sm:gap-6">
            <div className="min-w-0"><p className="break-words font-semibold">{l.contact.societe || "Sans société"}</p><p className="break-words text-muted-foreground">{[contactName(l.contact), l.contact.metier, l.contact.ville].filter(Boolean).join(", ")}</p>{l.why && <p className="font-medium text-amber-800">{l.why}{l.existing && <> <Link href={ficheHref(l.existing)} className="underline">Voir la fiche</Link></>}</p>}</div>
            <div className="min-w-0 text-muted-foreground sm:text-right"><p className="break-words">{l.contact.email || "Sans e-mail"}</p><p className="tabular-nums">{l.contact.telephone || "Sans téléphone"}</p><p className="text-xs">Ligne {l.line}</p></div>
          </li>
        ))}
        {!rows.length && <li className="p-6 text-center text-sm text-muted-foreground">Aucune ligne ici.</li>}
      </ul>
      {rows.length > SHOWN && <p className="text-sm text-muted-foreground">Et {rows.length - SHOWN} de plus.</p>}
    </section>
  );
}

function Mapping({ table, onChange }: { table: Table; onChange: (t: Table) => void }) {
  const body = table.header ? table.rows.slice(1) : table.rows;
  const unread = table.mapping.filter((m) => !m).length;
  // Une information ne peut venir que d'une seule colonne.
  const set = (i: number, f: Field | "") => onChange({ ...table, mapping: table.mapping.map((m, k) => (k === i ? f : f && m === f ? "" : m)) });
  return (
    <details className="rounded-xl border bg-card" open={!table.mapping.includes("societe") || !(table.mapping.includes("email") || table.mapping.includes("telephone")) || undefined}>
      <summary className="flex min-h-12 cursor-pointer flex-wrap items-center gap-x-2 px-5 py-3 text-sm"><span className="font-semibold">Colonnes reconnues : {table.mapping.length - unread} sur {table.mapping.length}</span><span className="font-semibold text-primary">Vérifier</span></summary>
      <div className="space-y-4 border-t p-5">
        <label className="flex min-h-11 md:min-h-9 cursor-pointer items-center gap-2.5 text-sm font-medium"><Checkbox checked={table.header} onCheckedChange={(v) => { const header = v === true; onChange({ ...table, header, mapping: guessMapping(table.rows, header) }); }} />La première ligne contient les titres</label>
        <ul className="grid gap-4 sm:grid-cols-2">{table.mapping.map((m, i) => { const sample = body.map((r) => r[i]).find(Boolean); return <li key={i} className="space-y-1.5"><Label htmlFor={`col-${i}`} className="break-words">{(table.header && table.rows[0][i]) || `Colonne ${i + 1}`}</Label><select id={`col-${i}`} className={selectClass} value={m} onChange={(e) => set(i, e.target.value as Field | "")}><option value="">Ne pas importer</option>{FIELDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><p className="truncate text-xs text-muted-foreground">{sample ? `Exemple : ${sample}` : "Colonne vide"}</p></li>; })}</ul>
      </div>
    </details>
  );
}
