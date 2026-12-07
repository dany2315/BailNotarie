"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  CircleAlert,
  Copy,
  Download,
  FileText,
  Loader2,
  RotateCcw,
  ScanText,
  ScrollText,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { copyToClipboard } from "@/lib/utils/copy";
import { getComparution, saveComparutionField, startComparutionReading } from "@/lib/actions/comparution";
import { buildComparution, comparutionText, coupleKind, type Line, type Run } from "@/lib/comparution/render";
import {
  FAMILY_STATUS_OPTIONS,
  MARRIAGE_REGIMES,
  PACS_REGIMES,
  fieldDomId,
  longDate,
  needsContract,
  type ComparutionFoyer,
  type ComparutionState,
  type FieldRef,
  type FieldScope,
  type FieldValue,
} from "@/lib/comparution/model";

/* -------------------------------------------------------------------------- */
/*                                   Champs                                   */
/* -------------------------------------------------------------------------- */

type FieldType = "text" | "date" | "choice" | "select";

interface FieldDef {
  key: string;
  label: string;
  type?: FieldType;
  options?: ReadonlyArray<{ value: string; label: string }>;
  placeholder?: string;
  hint?: string;
  wide?: boolean;
}

const CIVILITY = [
  { value: "M", label: "Monsieur" },
  { value: "MME", label: "Madame" },
];
const RESIDENT = [
  { value: "true", label: "Résident" },
  { value: "false", label: "Non-résident" },
];
const MODIFIED = [
  { value: "false", label: "Non" },
  { value: "true", label: "Oui" },
];

const PERSON_DEFS: FieldDef[] = [
  { key: "civility", label: "Civilité", type: "choice", options: CIVILITY, wide: true },
  { key: "firstNames", label: "Prénoms", placeholder: "Tous, dans l'ordre de l'état civil", wide: true },
  { key: "lastName", label: "Nom" },
  { key: "birthName", label: "Nom de naissance", placeholder: "S'il diffère" },
  { key: "birthDate", label: "Date de naissance", type: "date" },
  { key: "nationality", label: "Nationalité", placeholder: "française" },
  { key: "birthCity", label: "Ville de naissance" },
  { key: "birthCountry", label: "Pays de naissance" },
  { key: "profession", label: "Profession", wide: true },
  { key: "address", label: "Adresse", wide: true },
  { key: "familyStatus", label: "Situation familiale", type: "select", options: FAMILY_STATUS_OPTIONS },
  { key: "fiscalResident", label: "Résidence fiscale", type: "choice", options: RESIDENT },
];

/** Champs du foyer selon la situation (mariage, PACS, divorce, veuvage). */
function householdDefs(foyer: ComparutionFoyer): { title: string; defs: FieldDef[] } | null {
  const status = foyer.persons[0]?.fields.familyStatus.value;
  const alone = !coupleKind(foyer);
  const regime = foyer.household.regime.value;
  switch (status) {
    case "MARIE":
      return {
        title: "Mariage",
        defs: [
          ...(alone ? [{ key: "partnerName", label: "Conjoint", placeholder: "Madame Claire MARTIN", wide: true }] : []),
          { key: "unionPlace", label: "Mairie du mariage", placeholder: "Paris 11e" },
          { key: "unionDate", label: "Date du mariage", type: "date" },
          { key: "regime", label: "Régime matrimonial", type: "select", options: MARRIAGE_REGIMES, wide: true },
          ...(needsContract(regime)
            ? [
                { key: "contractDate", label: "Date du contrat de mariage", type: "date" as const },
                { key: "contractNotary", label: "Notaire du contrat", placeholder: "Maître Paul DURAND, notaire à Lyon", hint: "Facultatif" },
              ]
            : []),
          { key: "regimeModified", label: "Régime modifié depuis", type: "choice", options: MODIFIED },
        ],
      };
    case "PACS":
      return {
        title: "PACS",
        defs: [
          ...(alone ? [{ key: "partnerName", label: "Partenaire", placeholder: "Madame Claire MARTIN", wide: true }] : []),
          { key: "unionDate", label: "Date d'enregistrement", type: "date" },
          { key: "unionPlace", label: "Enregistré", placeholder: "à la mairie de Lyon" },
          { key: "regime", label: "Régime", type: "select", options: PACS_REGIMES },
          { key: "regimeModified", label: "Convention modifiée depuis", type: "choice", options: MODIFIED },
        ],
      };
    case "DIVORCE":
      return {
        title: "Divorce",
        defs: [
          { key: "partnerName", label: "Ex-conjoint", placeholder: "Madame Claire MARTIN", wide: true },
          { key: "divorceCourt", label: "Jugement rendu par", placeholder: "le tribunal judiciaire de Paris" },
          { key: "divorceDate", label: "Date du jugement", type: "date" },
        ],
      };
    case "VEUF":
      return { title: "Veuvage", defs: [{ key: "partnerName", label: "Conjoint décédé", placeholder: "Madame Claire MARTIN", wide: true }] };
    default:
      return null;
  }
}

const COMPANY_DEFS: FieldDef[] = [
  { key: "legalName", label: "Dénomination", wide: true },
  { key: "legalForm", label: "Forme", placeholder: "société civile immobilière" },
  { key: "capital", label: "Capital", placeholder: "1 000,00 euros" },
  { key: "address", label: "Siège", wide: true },
  { key: "siren", label: "SIREN" },
  { key: "rcsCity", label: "Ville du RCS" },
  { key: "representative", label: "Représentée par", placeholder: "Monsieur Jean DUPONT" },
  { key: "representativeRole", label: "En sa qualité de", placeholder: "gérant" },
];

const SOURCE_LABELS: Record<string, string> = {
  AI: "Lu dans la pièce",
  FORM: "Formulaire",
  MANUAL: "Saisi par vous",
  DEFAULT: "Par défaut",
};

const refKey = (ref: FieldRef) => `${ref.clientId}|${ref.personId ?? ref.scope}|${ref.key}`;

function displayValue(def: FieldDef, value: string | null | undefined) {
  if (!value) return "";
  if (def.type === "date") return longDate(value) ?? value;
  return def.options?.find((o) => o.value === value)?.label ?? value;
}

function Field({
  def,
  fieldRef,
  value,
  missing,
  saving,
  onSave,
}: {
  def: FieldDef;
  fieldRef: FieldRef;
  value: FieldValue;
  missing: boolean;
  saving: boolean;
  onSave: (value: string | null) => void;
}) {
  const id = fieldDomId(fieldRef);
  const [draft, setDraft] = React.useState(value.value ?? "");
  React.useEffect(() => setDraft(value.value ?? ""), [value.value]);
  const commit = (next: string) => {
    const clean = next.trim();
    if (clean === (value.value ?? "")) return;
    onSave(clean || null);
  };
  const type = def.type ?? "text";
  const ring = missing ? "border-amber-300 bg-amber-50/60 focus-visible:ring-amber-300/50" : "";

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", def.wide && "sm:col-span-2")}>
      <div className="flex min-h-5 items-center justify-between gap-2">
        <Label htmlFor={id} className="text-[12.5px] font-medium text-foreground/80">
          {def.label}
          {def.hint && <span className="ml-1 font-normal text-muted-foreground">· {def.hint}</span>}
        </Label>
        <span className="flex shrink-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
          {saving ? (
            <Loader2 className="size-3 animate-spin" aria-label="Enregistrement" />
          ) : missing ? (
            <span className="font-medium text-amber-700">À compléter</span>
          ) : value.source ? (
            <span className="inline-flex items-center gap-1">
              {value.source === "AI" && <ScanText className="size-3" aria-hidden />}
              {SOURCE_LABELS[value.source]}
            </span>
          ) : null}
          {value.source === "MANUAL" && value.fallback !== undefined && !saving && (
            <button
              type="button"
              onClick={() => onSave(null)}
              className="inline-flex items-center gap-0.5 rounded px-1 font-medium text-primary hover:underline"
              title={value.fallback ? `Revenir à « ${displayValue(def, value.fallback)} »` : "Effacer la saisie"}
            >
              <RotateCcw className="size-3" aria-hidden />
              Rétablir
            </button>
          )}
        </span>
      </div>

      {type === "choice" ? (
        <div id={id} role="radiogroup" aria-label={def.label} tabIndex={-1} className={cn("flex rounded-lg border bg-muted/40 p-0.5 outline-none", missing && "border-amber-300 bg-amber-50/60")}>
          {def.options!.map((option) => {
            const active = value.value === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => !active && onSave(option.value)}
                className={cn(
                  "h-8 flex-1 rounded-md px-3 text-[13px] font-medium transition-colors",
                  active ? "bg-background text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      ) : type === "select" ? (
        <Select value={value.value ?? undefined} onValueChange={(next) => onSave(next)}>
          <SelectTrigger id={id} className={cn("h-9 w-full", ring)}>
            <SelectValue placeholder="Choisir" />
          </SelectTrigger>
          <SelectContent>
            {def.options!.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input
          id={id}
          type={type === "date" ? "date" : "text"}
          value={draft}
          placeholder={def.placeholder}
          onChange={(event) => {
            setDraft(event.target.value);
            if (type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(event.target.value)) commit(event.target.value);
          }}
          // Valeur du champ lui-même : la saisie la plus récente, même si l'état n'est pas encore à jour.
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") (event.target as HTMLInputElement).blur();
            if (event.key === "Escape") setDraft(value.value ?? "");
          }}
          className={cn("h-9", ring)}
        />
      )}

      {value.aiValue && !saving && (
        <p className="flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-amber-800">
          <AlertTriangle className="size-3 shrink-0" aria-hidden />
          La pièce indique « {displayValue(def, value.aiValue)} »
          <button type="button" onClick={() => onSave(value.aiValue!)} className="font-medium underline-offset-2 hover:underline">
            Utiliser
          </button>
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   Aperçu                                   */
/* -------------------------------------------------------------------------- */

function RunView({ run, onBlank }: { run: Run; onBlank: (ref: FieldRef) => void }) {
  if ("text" in run) return <>{run.text}</>;
  if (!run.ref) return <span className="rounded bg-muted px-1 font-sans text-[0.85em] text-muted-foreground">[{run.blank}]</span>;
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onBlank(run.ref!);
      }}
      className="rounded-[3px] bg-amber-100 px-1 font-sans text-[0.82em] font-medium text-amber-900 ring-1 ring-amber-300/70 transition-colors hover:bg-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
    >
      {run.blank}
    </button>
  );
}

function Preview({
  lines,
  selected,
  onSelect,
  onBlank,
}: {
  lines: Line[];
  selected: string | null;
  onSelect: (clientId: string) => void;
  onBlank: (ref: FieldRef) => void;
}) {
  // Lignes consécutives d'une même partie regroupées : on les met en avant quand elle est ouverte.
  const groups: Array<{ foyer?: string; lines: Line[] }> = [];
  for (const line of lines) {
    const last = groups[groups.length - 1];
    if (line.foyer && last?.foyer === line.foyer) last.lines.push(line);
    else if (line.foyer && line.runs.length === 0 && last?.foyer) last.lines.push(line);
    else groups.push({ foyer: line.foyer, lines: [line] });
  }
  const paragraph = (line: Line, index: number) =>
    line.runs.length === 0 ? (
      <div key={index} className="h-[1.1em]" aria-hidden />
    ) : (
      <p key={index} className={cn("text-justify", line.align === "right" && "text-right", line.bold && "font-bold")}>
        {line.runs.map((run, i) => (
          <RunView key={i} run={run} onBlank={onBlank} />
        ))}
      </p>
    );

  return (
    <article className="mx-auto w-full max-w-[720px] rounded-sm bg-white px-8 py-10 font-serif text-[15px] leading-[1.75] text-neutral-900 shadow-[0_1px_3px_rgba(15,23,42,0.08),0_8px_24px_-12px_rgba(15,23,42,0.12)] ring-1 ring-black/5 sm:px-14 sm:py-14">
      {groups.map((group, g) =>
        group.foyer ? (
          <div
            key={g}
            onClick={() => onSelect(group.foyer!)}
            className={cn(
              "-mx-3 cursor-pointer rounded-md px-3 py-1 transition-colors",
              selected === group.foyer ? "bg-primary/[0.045] ring-1 ring-primary/15" : "hover:bg-muted/50",
            )}
          >
            {group.lines.map(paragraph)}
          </div>
        ) : (
          <React.Fragment key={g}>{group.lines.map(paragraph)}</React.Fragment>
        ),
      )}
    </article>
  );
}

function PieceView({ assignmentId, docId, mimeType, label }: { assignmentId: string; docId: string; mimeType: string | null; label: string }) {
  const src = `/api/notaire/dossiers/${assignmentId}/files/${docId}`;
  if (mimeType?.startsWith("image/")) {
    return (
      <div className="flex min-h-full items-start justify-center p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={label} className="max-w-full rounded-md bg-white shadow-sm ring-1 ring-black/5" />
      </div>
    );
  }
  return <iframe src={`${src}#view=FitH`} title={label} className="h-full w-full border-0 bg-white" />;
}

/* -------------------------------------------------------------------------- */
/*                                 Une partie                                 */
/* -------------------------------------------------------------------------- */

function ReadingBanner({
  foyer,
  busy,
  onRead,
  onShowPiece,
}: {
  foyer: ComparutionFoyer;
  busy: boolean;
  onRead: (force: boolean) => void;
  onShowPiece: (id: string) => void;
}) {
  const { reading } = foyer;
  const at = reading.at
    ? new Date(reading.at).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })
    : null;
  const names = foyer.persons.map((p) => p.name);
  const notes = reading.notes.map((note) => note.replace(/\bP(\d+)\b/g, (m, n) => names[Number(n) - 1] ?? m));

  let tone = "border-border bg-muted/40 text-foreground";
  let icon = <ScanText className="size-4 text-muted-foreground" />;
  let text: React.ReactNode = null;
  let action: React.ReactNode = null;
  switch (reading.status) {
    case "MISSING_DOCUMENTS":
      tone = "border-amber-200 bg-amber-50 text-amber-950";
      icon = <CircleAlert className="size-4 text-amber-600" />;
      text = (
        <>
          <span className="font-medium">Lecture automatique en attente.</span> Il manque : {foyer.missingPieces.join(", ")}. Vous pouvez remplir à la main
          en attendant, ou demander la pièce depuis le dossier.
        </>
      );
      break;
    case "TO_READ":
    case "RUNNING":
      tone = "border-primary/20 bg-primary/[0.05] text-foreground";
      icon = <Loader2 className="size-4 animate-spin text-primary" />;
      text = (
        <>
          <span className="font-medium">Lecture des pièces en cours…</span> Les champs se remplissent d&apos;eux-mêmes, en général en moins d&apos;une minute.
        </>
      );
      break;
    case "SUCCEEDED":
      icon = <Check className="size-4 text-emerald-600" />;
      text = <>Pièces lues{at ? ` le ${at}` : ""}. Vérifiez et complétez si besoin.</>;
      action = (
        <Button variant="ghost" size="sm" className="h-7 px-2 text-[12px]" disabled={busy} onClick={() => onRead(true)}>
          Relire
        </Button>
      );
      break;
    case "FAILED":
      tone = "border-red-200 bg-red-50 text-red-950";
      icon = <CircleAlert className="size-4 text-red-600" />;
      text = <>{reading.error ?? "La lecture a échoué."} Vous pouvez aussi remplir à la main.</>;
      action = (
        <Button variant="outline" size="sm" className="h-7 bg-background px-2 text-[12px]" disabled={busy} onClick={() => onRead(true)}>
          Relancer
        </Button>
      );
      break;
    case "NOT_CONFIGURED":
      text = <>Lecture automatique indisponible sur ce serveur. Remplissez à la main en vous aidant des pièces.</>;
      break;
    case "TOO_LARGE":
      text = <>Pièces trop lourdes pour la lecture automatique. Remplissez à la main en vous aidant des pièces.</>;
      break;
  }

  return (
    <div className={cn("rounded-xl border px-3.5 py-3 text-[13px] leading-relaxed", tone)}>
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <p className="min-w-0 flex-1">{text}</p>
        {action}
      </div>
      {notes.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-black/5 pt-2 text-[12.5px] text-amber-900">
          {notes.map((note, i) => (
            <li key={i} className="flex gap-1.5">
              <AlertTriangle className="mt-[3px] size-3 shrink-0" aria-hidden />
              {note}
            </li>
          ))}
        </ul>
      )}
      {foyer.pieces.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {foyer.pieces.map((piece) => (
            <button
              key={piece.id}
              type="button"
              onClick={() => onShowPiece(piece.id)}
              className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-[12px] font-medium text-foreground/80 hover:border-primary/40 hover:text-foreground"
            >
              <FileText className="size-3.5 text-muted-foreground" aria-hidden />
              {piece.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FieldGroup({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h4 className="flex items-baseline gap-2 border-b pb-2 text-[13.5px] font-semibold">
        {title}
        {subtitle && <span className="text-[12px] font-normal text-muted-foreground">{subtitle}</span>}
      </h4>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">{children}</div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*                                  Écran                                     */
/* -------------------------------------------------------------------------- */

export function ComparutionButton({ assignmentId }: { assignmentId: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button variant="outline" className="h-10 gap-2" onClick={() => setOpen(true)}>
        <ScrollText className="size-4" />
        Comparution
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex h-[94vh] max-h-[94vh] w-[min(1480px,97vw)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none" showCloseButton>
          {open && <Workspace assignmentId={assignmentId} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Workspace({ assignmentId }: { assignmentId: string }) {
  const [state, setState] = React.useState<ComparutionState | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [left, setLeft] = React.useState<string>("preview");
  const [saving, setSaving] = React.useState<Set<string>>(new Set());
  const [reading, setReading] = React.useState<Set<string>>(new Set());
  const requested = React.useRef<Set<string>>(new Set());
  const pending = React.useRef<Promise<unknown>[]>([]);
  const editorRef = React.useRef<HTMLDivElement>(null);

  const accept = React.useCallback((result: Awaited<ReturnType<typeof getComparution>>) => {
    if (result.success) {
      setState(result.state);
      setError(null);
    } else setError(result.error);
  }, []);

  React.useEffect(() => {
    getComparution(assignmentId).then(accept);
  }, [assignmentId, accept]);

  // Partie ouverte au départ : la première qui a encore des blancs.
  const doc = React.useMemo(() => (state ? buildComparution(state) : null), [state]);
  const blankKeys = React.useMemo(() => new Set((doc?.blanks ?? []).map(refKey)), [doc]);
  React.useEffect(() => {
    if (!state || selected) return;
    const withBlanks = state.foyers.find((f) => doc?.blanks.some((b) => b.clientId === f.clientId));
    setSelected((withBlanks ?? state.foyers[0])?.clientId ?? null);
  }, [state, doc, selected]);

  const runReading = React.useCallback(
    async (clientId: string, force: boolean) => {
      setReading((s) => new Set(s).add(clientId));
      const result = await startComparutionReading({ assignmentId, clientId, force });
      setReading((s) => {
        const next = new Set(s);
        next.delete(clientId);
        return next;
      });
      if (!result.success) toast.error(result.error);
      accept(result);
    },
    [assignmentId, accept],
  );

  // Lecture lancée à l'ouverture pour chaque partie dont toutes les pièces sont là et pas encore lues.
  React.useEffect(() => {
    if (!state) return;
    for (const foyer of state.foyers) {
      if (foyer.reading.status === "TO_READ" && !requested.current.has(foyer.clientId)) {
        requested.current.add(foyer.clientId);
        runReading(foyer.clientId, false);
      }
    }
  }, [state, runReading]);

  // Lecture en cours : l'état est relu toutes les 3 secondes.
  const inProgress = !!state?.foyers.some((f) => f.reading.status === "RUNNING");
  React.useEffect(() => {
    if (!inProgress) return;
    const timer = window.setTimeout(() => getComparution(assignmentId).then(accept), 3000);
    return () => window.clearTimeout(timer);
  }, [inProgress, state, assignmentId, accept]);

  const save = (ref: FieldRef, value: string | null) => {
    const key = refKey(ref);
    setSaving((s) => new Set(s).add(key));
    const promise = saveComparutionField({ assignmentId, clientId: ref.clientId, personId: ref.personId, scope: ref.scope, key: ref.key, value }).then(
      (result) => {
        setSaving((s) => {
          const next = new Set(s);
          next.delete(key);
          return next;
        });
        if (!result.success) toast.error(result.error);
        else accept(result);
      },
    );
    pending.current.push(promise);
    promise.finally(() => {
      pending.current = pending.current.filter((p) => p !== promise);
    });
  };

  const focusField = (ref: FieldRef) => {
    setSelected(ref.clientId);
    window.setTimeout(() => {
      const el = document.getElementById(fieldDomId(ref));
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus({ preventScroll: true });
      el.animate?.([{ boxShadow: "0 0 0 0 rgba(245,158,11,0)" }, { boxShadow: "0 0 0 4px rgba(245,158,11,0.35)" }, { boxShadow: "0 0 0 0 rgba(245,158,11,0)" }], {
        duration: 900,
      });
    }, 60);
  };

  const download = async () => {
    // Une saisie en cours (champ quitté en cliquant ici) est enregistrée avant de préparer le Word.
    (document.activeElement as HTMLElement | null)?.blur?.();
    await new Promise((r) => window.setTimeout(r, 0));
    await Promise.all(pending.current);
    window.location.href = `/api/notaire/dossiers/${assignmentId}/comparution`;
  };

  const copyText = async () => {
    if (!doc) return;
    const ok = await copyToClipboard(comparutionText(doc));
    if (ok) toast.success("Comparution copiée", { duration: 1800 });
    else toast.error("Copie impossible");
  };

  if (!state) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <DialogTitle className="sr-only">Comparution</DialogTitle>
        <DialogDescription className="sr-only">Chargement</DialogDescription>
        {error ? <p className="text-[14px] text-muted-foreground">{error}</p> : <Loader2 className="size-5 animate-spin text-muted-foreground" />}
      </div>
    );
  }

  const foyer = state.foyers.find((f) => f.clientId === selected) ?? state.foyers[0] ?? null;
  const blanksIn = (clientId: string) => (doc?.blanks ?? []).filter((b) => b.clientId === clientId).length;
  const totalBlanks = doc?.blanks.length ?? 0;
  const leftPiece = foyer?.pieces.find((p) => p.id === left) ?? null;
  const roleLabel = (f: ComparutionFoyer) => (f.role === "OWNER" ? "Bailleur" : state.commercial ? "Preneur" : "Locataire");

  const field = (def: FieldDef, scope: FieldScope, value: FieldValue | undefined, personId?: string) => {
    if (!foyer || !value) return null;
    const ref: FieldRef = { clientId: foyer.clientId, personId, scope, key: def.key };
    // Nom de naissance : utile surtout pour une femme mariée ; masqué pour un homme sans valeur.
    if (def.key === "birthName" && !value.value) {
      const person = foyer.persons.find((p) => p.id === personId);
      if (person?.fields.civility.value === "M") return null;
    }
    return (
      <Field
        key={`${personId ?? scope}-${def.key}`}
        def={def}
        fieldRef={ref}
        value={value}
        missing={blankKeys.has(refKey(ref))}
        saving={saving.has(refKey(ref))}
        onSave={(next) => save(ref, next)}
      />
    );
  };
  const household = foyer?.kind === "PERSONS" ? householdDefs(foyer) : null;

  return (
    <>
      {/* En-tête */}
      <header className="flex flex-col gap-3 border-b px-5 py-4 pr-14 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0">
          <DialogTitle className="text-[18px] font-semibold tracking-tight">Comparution</DialogTitle>
          <DialogDescription className="mt-0.5 truncate text-[13px]">
            {state.address}
            {" · "}
            {totalBlanks === 0 ? (
              <span className="font-medium text-emerald-700">complète</span>
            ) : (
              <span className="font-medium text-amber-700">
                {totalBlanks} élément{totalBlanks > 1 ? "s" : ""} à compléter
              </span>
            )}
          </DialogDescription>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="outline" className="h-9 gap-2" onClick={copyText}>
            <Copy className="size-4" />
            Copier le texte
          </Button>
          <Button className="h-9 gap-2" onClick={download} title={totalBlanks > 0 ? "Les éléments à compléter seront surlignés en jaune dans le Word" : state.fileName}>
            <Download className="size-4" />
            Télécharger le Word
          </Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(400px,1fr)]">
        {/* Gauche : l'aperçu, ou une pièce de la partie ouverte pour la lire en remplissant */}
        <div className="flex min-h-0 flex-col border-b bg-muted/40 lg:border-r lg:border-b-0">
          <div role="tablist" className="flex shrink-0 gap-1 overflow-x-auto border-b bg-background/60 px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[{ id: "preview", label: "Aperçu de l'acte" }, ...(foyer?.pieces ?? []).map((p) => ({ id: p.id, label: p.label }))].map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={left === tab.id || (tab.id === "preview" && !leftPiece)}
                onClick={() => setLeft(tab.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12.5px] font-medium transition-colors",
                  left === tab.id || (tab.id === "preview" && !leftPiece)
                    ? "bg-background text-foreground shadow-sm ring-1 ring-border"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.id === "preview" ? <ScrollText className="size-3.5" aria-hidden /> : <FileText className="size-3.5" aria-hidden />}
                {tab.label}
              </button>
            ))}
          </div>
          <div className="min-h-[50vh] flex-1 overflow-auto lg:min-h-0">
            {leftPiece ? (
              <PieceView key={leftPiece.id} assignmentId={assignmentId} docId={leftPiece.id} mimeType={leftPiece.mimeType} label={leftPiece.label} />
            ) : (
              <div className="px-3 py-6 sm:px-8">
                {doc && <Preview lines={doc.lines} selected={foyer?.clientId ?? null} onSelect={setSelected} onBlank={focusField} />}
              </div>
            )}
          </div>
        </div>

        {/* Droite : les parties, et les champs de la partie ouverte */}
        <div className="flex min-h-0 flex-col">
          <nav aria-label="Parties" className="flex shrink-0 gap-1.5 overflow-x-auto border-b px-4 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {state.foyers.map((f) => {
              const count = blanksIn(f.clientId);
              const active = f.clientId === foyer?.clientId;
              return (
                <button
                  key={f.clientId}
                  type="button"
                  onClick={() => {
                    setSelected(f.clientId);
                    if (!f.pieces.some((p) => p.id === left)) setLeft("preview");
                  }}
                  className={cn(
                    "flex min-w-0 shrink-0 flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors",
                    active ? "border-primary/40 bg-primary/[0.05] ring-1 ring-primary/20" : "hover:bg-muted/60",
                  )}
                >
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{roleLabel(f)}</span>
                  <span className="max-w-[220px] truncate text-[13.5px] font-medium">{f.name}</span>
                  <span className={cn("mt-0.5 inline-flex items-center gap-1 text-[11.5px]", count === 0 ? "text-emerald-700" : "text-amber-700")}>
                    {f.reading.status === "RUNNING" || f.reading.status === "TO_READ" ? (
                      <>
                        <Loader2 className="size-3 animate-spin text-primary" /> <span className="text-muted-foreground">Lecture…</span>
                      </>
                    ) : count === 0 ? (
                      <>
                        <Check className="size-3" /> Complète
                      </>
                    ) : (
                      `${count} à compléter`
                    )}
                  </span>
                </button>
              );
            })}
          </nav>

          <div ref={editorRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
            {!foyer ? (
              <p className="text-[13.5px] text-muted-foreground">Aucune partie dans ce dossier pour le moment.</p>
            ) : (
              <div className="flex flex-col gap-6">
                <ReadingBanner
                  foyer={foyer}
                  busy={reading.has(foyer.clientId)}
                  onRead={(force) => runReading(foyer.clientId, force)}
                  onShowPiece={setLeft}
                />

                {foyer.kind === "COMPANY" && foyer.company && (
                  <FieldGroup title="Société" subtitle={foyer.companyPending ? "En cours d'immatriculation" : undefined}>
                    {COMPANY_DEFS.filter((d) => !foyer.companyPending || !["capital", "siren", "rcsCity"].includes(d.key)).map((def) =>
                      field(def, "company", foyer.company![def.key as keyof typeof foyer.company]),
                    )}
                  </FieldGroup>
                )}

                {foyer.persons.map((person, index) => (
                  <FieldGroup key={person.id} title={person.name} subtitle={foyer.persons.length > 1 ? (index === 0 ? "Personne principale" : "Co-signataire") : undefined}>
                    {PERSON_DEFS.map((def) => field(def, "person", person.fields[def.key as keyof typeof person.fields], person.id))}
                  </FieldGroup>
                ))}

                {household && (
                  <FieldGroup title={household.title} subtitle={coupleKind(foyer) ? "Commun au couple" : undefined}>
                    {household.defs.map((def) => field(def, "household", foyer.household[def.key as keyof typeof foyer.household]))}
                  </FieldGroup>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
