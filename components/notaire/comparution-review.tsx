"use client";

import * as React from "react";
import { stepKeys } from "@/lib/utils/step-keys";
import { ArrowLeft, Check, Copy, Download, FileText, Loader2, RotateCcw, ScanText } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { StepRail } from "@/components/admin/fiche/piece-sheet";
import { cn } from "@/lib/utils";
import { copyRich } from "@/lib/utils/copy";
import { getComparution, saveComparutionField, startComparutionReading } from "@/lib/actions/comparution";
import { buildComparution, comparutionHtml, comparutionText, type ComparutionDocument, type Line, type Run } from "@/lib/comparution/render";
import {
  FAMILY_STATUS_OPTIONS,
  FIELD_LABELS,
  MARRIAGE_REGIMES,
  PACS_REGIMES,
  longDate,
  type ComparutionFoyer,
  type ComparutionState,
  type FieldRef,
  type FieldValue,
} from "@/lib/comparution/model";

/* -------------------------------------------------------------------------- */
/*                         État partagé par le parcours                       */
/* -------------------------------------------------------------------------- */

interface ComparutionContextValue {
  assignmentId: string;
  state: ComparutionState | null;
  doc: ComparutionDocument | null;
  error: string | null;
  saving: Set<string>;
  save: (ref: FieldRef, value: string | null) => Promise<boolean>;
  reread: (clientId: string) => void;
}

const ComparutionContext = React.createContext<ComparutionContextValue | null>(null);
export const useComparution = () => React.useContext(ComparutionContext);

const refKey = (ref: FieldRef) => `${ref.clientId}|${ref.personId ?? ref.scope}|${ref.key}`;

/**
 * La comparution du dossier, pour tout le parcours du notaire : chargée à l'ouverture du dossier, lecture des
 * pièces lancée pour chaque partie dont les pièces sont là (et pas encore lues), suivie jusqu'à la fin.
 */
export function ComparutionProvider({ assignmentId, children }: { assignmentId: string; children: React.ReactNode }) {
  const [state, setState] = React.useState<ComparutionState | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState<Set<string>>(new Set());
  const requested = React.useRef<Set<string>>(new Set());
  // La fiche change (lecture terminée, correction) : le reste du dossier (noms, pièces) est relu.
  const router = useRouter();

  const accept = React.useCallback((result: Awaited<ReturnType<typeof getComparution>>) => {
    if (result.success) {
      setState(result.state);
      setError(null);
    } else setError(result.error);
  }, []);

  // Le serveur ne répond pas (réseau, déploiement en cours) : on le dit au lieu de tourner sans fin.
  const failed = React.useCallback(() => setError("La comparution n'a pas pu être chargée. Rechargez la page."), []);

  React.useEffect(() => {
    getComparution(assignmentId).then(accept, failed);
  }, [assignmentId, accept, failed]);

  const read = React.useCallback(
    (clientId: string, force: boolean) =>
      startComparutionReading({ assignmentId, clientId, force }).then((result) => {
        if (!result.success && force) toast.error(result.error);
        accept(result);
        if (result.success && !result.state.foyers.some((f) => f.reading.status === "RUNNING")) router.refresh();
      }, failed),
    [assignmentId, accept, router, failed],
  );

  React.useEffect(() => {
    for (const foyer of state?.foyers ?? []) {
      if (foyer.reading.status === "TO_READ" && !requested.current.has(foyer.clientId)) {
        requested.current.add(foyer.clientId);
        read(foyer.clientId, false);
      }
    }
  }, [state, read]);

  // Lecture en cours : l'état est relu toutes les 3 secondes.
  const running = !!state?.foyers.some((f) => f.reading.status === "RUNNING");
  const wasRunning = React.useRef(false);
  React.useEffect(() => {
    if (wasRunning.current && !running) router.refresh();
    wasRunning.current = running;
  }, [running, router]);
  React.useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => getComparution(assignmentId).then(accept, failed), 3000);
    return () => window.clearTimeout(timer);
  }, [running, state, assignmentId, accept, failed]);

  const save = React.useCallback(
    async (ref: FieldRef, value: string | null) => {
      const key = refKey(ref);
      setSaving((s) => new Set(s).add(key));
      const result = await saveComparutionField({ assignmentId, clientId: ref.clientId, personId: ref.personId, scope: ref.scope, key: ref.key, value }).catch(
        () => ({ success: false as const, error: "Enregistrement impossible. Réessayez dans un instant." }),
      );
      setSaving((s) => {
        const next = new Set(s);
        next.delete(key);
        return next;
      });
      if (!result.success) {
        toast.error(result.error);
        return false;
      }
      accept(result);
      router.refresh();
      return true;
    },
    [assignmentId, accept, router],
  );

  const doc = React.useMemo(() => (state ? buildComparution(state) : null), [state]);
  const value = React.useMemo<ComparutionContextValue>(
    () => ({ assignmentId, state, doc, error, saving, save, reread: (clientId) => read(clientId, true) }),
    [assignmentId, state, doc, error, saving, save, read],
  );
  return <ComparutionContext.Provider value={value}>{children}</ComparutionContext.Provider>;
}

/* -------------------------------------------------------------------------- */
/*                                   Champs                                   */
/* -------------------------------------------------------------------------- */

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
const DATE_KEYS = new Set(["birthDate", "unionDate", "contractDate", "divorceDate"]);

type Option = { value: string; label: string };

function fieldValueOf(foyer: ComparutionFoyer, ref: FieldRef): FieldValue | null {
  if (ref.scope === "person") return (foyer.persons.find((p) => p.id === ref.personId)?.fields as Record<string, FieldValue> | undefined)?.[ref.key] ?? null;
  if (ref.scope === "household") return (foyer.household as Record<string, FieldValue>)[ref.key] ?? null;
  return (foyer.company as Record<string, FieldValue> | null)?.[ref.key] ?? null;
}

const statusOf = (foyer: ComparutionFoyer) => foyer.persons[0]?.fields.familyStatus.value ?? null;

/** Ce que le champ attend : libellé dans le contexte du foyer, type de saisie, aide. */
function fieldSpec(foyer: ComparutionFoyer, ref: FieldRef): { label: string; options?: Option[]; choice?: boolean; date?: boolean; hint?: string } {
  const status = statusOf(foyer);
  const pacs = status === "PACS";
  const label =
    ref.scope === "household"
      ? ({
          unionPlace: pacs ? "Lieu d'enregistrement du PACS" : "Mairie du mariage",
          unionDate: pacs ? "Date du PACS" : "Date du mariage",
          regime: pacs ? "Régime du PACS" : "Régime matrimonial",
          contractDate: "Date du contrat de mariage",
          contractNotary: "Notaire du contrat",
          regimeModified: pacs ? "Convention modifiée depuis" : "Régime modifié depuis",
          partnerName: status === "DIVORCE" ? "Ex-conjoint" : status === "VEUF" ? "Conjoint décédé" : pacs ? "Partenaire" : "Conjoint",
        } as Record<string, string>)[ref.key] ?? FIELD_LABELS[ref.key] ?? ref.key
      : FIELD_LABELS[ref.key] ?? ref.key;
  if (ref.key === "civility") return { label, options: CIVILITY, choice: true };
  if (ref.key === "fiscalResident") return { label, options: RESIDENT, choice: true };
  if (ref.key === "regimeModified") return { label, options: MODIFIED, choice: true };
  if (ref.key === "familyStatus") return { label, options: [...FAMILY_STATUS_OPTIONS] };
  if (ref.key === "regime") return { label, options: pacs ? [...PACS_REGIMES] : [...MARRIAGE_REGIMES] };
  if (DATE_KEYS.has(ref.key)) {
    return {
      label,
      date: true,
      hint:
        ref.key === "unionDate" && !pacs
          ? "Le contrat de mariage est signé avant le mariage : il ne donne pas cette date. Elle figure sur l'acte de mariage ou le livret de famille."
          : undefined,
    };
  }
  return { label };
}

function shown(foyer: ComparutionFoyer, ref: FieldRef, value: string | null | undefined) {
  if (!value) return "vide";
  const spec = fieldSpec(foyer, ref);
  if (spec.date) return longDate(value) ?? value;
  return spec.options?.find((o) => o.value === value)?.label ?? value;
}

const shortDay = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });

/** Modifier une valeur de l'acte : elle s'écrit dans la fiche du client, avec son historique. */
function FieldEditor({ foyer, fieldRef, onClose }: { foyer: ComparutionFoyer; fieldRef: FieldRef; onClose: () => void }) {
  const ctx = useComparution()!;
  const value = fieldValueOf(foyer, fieldRef);
  const spec = fieldSpec(foyer, fieldRef);
  const [draft, setDraft] = React.useState(value?.value ?? "");
  const busy = ctx.saving.has(refKey(fieldRef));
  const inputRef = React.useRef<HTMLInputElement>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    setDraft(value?.value ?? "");
    window.setTimeout(() => {
      boxRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      inputRef.current?.focus({ preventScroll: true });
    }, 30);
  }, [refKey(fieldRef)]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = async (next: string) => {
    const clean = next.trim();
    if (clean === (value?.value ?? "")) return onClose();
    if (await ctx.save(fieldRef, clean || null)) onClose();
  };

  return (
    <div ref={boxRef} className="flex scroll-my-3 flex-col gap-3 rounded-xl border border-primary/25 bg-primary/[0.03] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="acte-editor" className="text-[13px] font-semibold">
          {spec.label}
        </label>
        {busy && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
      </div>
      {spec.options ? (
        <div role="radiogroup" aria-label={spec.label} className={cn("flex flex-wrap gap-1.5", spec.choice && "flex-nowrap")}>
          {spec.options.map((option) => {
            const active = value?.value === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={busy}
                onClick={() => commit(option.value)}
                className={cn(
                  "h-9 rounded-lg border px-3 text-[13.5px] font-medium transition-colors",
                  spec.choice && "flex-1",
                  active ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:border-primary/40",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      ) : (
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            commit(draft);
          }}
        >
          <Input
            id="acte-editor"
            ref={inputRef}
            type={spec.date ? "date" : "text"}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && onClose()}
            className="h-10 flex-1 bg-background text-[14.5px]"
          />
          <Button type="submit" className="h-10" disabled={busy}>
            Enregistrer
          </Button>
        </form>
      )}
      {spec.hint && <p className="text-[12.5px] leading-snug text-muted-foreground">{spec.hint}</p>}
      {value?.aiValue && (
        <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-amber-900">
          La pièce indique « {shown(foyer, fieldRef, value.aiValue)} »
          <button type="button" className="font-semibold underline-offset-2 hover:underline" onClick={() => commit(value.aiValue!)}>
            Utiliser
          </button>
        </p>
      )}
      {(value?.history?.length ?? 0) > 0 && (
        <div className="flex flex-col gap-1 border-t pt-2.5">
          <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">Historique</p>
          <ul className="flex flex-col gap-0.5 text-[12.5px] text-muted-foreground">
            {value!.history!.map((entry, index) => (
              <li key={index}>
                <span className="tabular-nums">{shortDay(entry.at)}</span> · {entry.who} : « {shown(foyer, fieldRef, entry.value)} »
              </li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" onClick={onClose} className="self-start text-[12.5px] font-medium text-muted-foreground hover:text-foreground">
        Fermer
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                               Texte de l'acte                              */
/* -------------------------------------------------------------------------- */

function ActeRun({
  run,
  foyer,
  focused,
  active,
  onEdit,
}: {
  run: Run;
  foyer: ComparutionFoyer | null;
  focused: boolean;
  active: boolean;
  onEdit?: (ref: FieldRef) => void;
}) {
  if (!run.ref || !foyer || !onEdit || run.ref.clientId !== foyer.clientId) {
    return "text" in run ? run.bold ? <b>{run.text}</b> : <>{run.text}</> : <span className="rounded bg-amber-100 px-1 font-sans text-[0.8em] font-medium text-amber-900">{run.blank}</span>;
  }
  const ref = run.ref;
  if ("blank" in run) {
    return (
      <button
        type="button"
        onClick={() => onEdit(ref)}
        className={cn(
          "rounded-[4px] bg-amber-100 px-1.5 py-px font-sans text-[0.8em] font-semibold text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-200",
          active && "ring-2 ring-amber-500",
        )}
      >
        {run.blank}
      </button>
    );
  }
  const value = fieldValueOf(foyer, ref);
  const changed = value?.source === "AI" && !!value.previous;
  const read = value?.source === "AI";
  // Un span (et non un bouton) : la valeur se coupe comme le texte de l'acte, la ponctuation reste collée.
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={() => onEdit(ref)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onEdit(ref);
        }
      }}
      title="Modifier"
      className={cn(
        "cursor-pointer rounded-[3px] px-[1px] underline [box-decoration-break:clone] decoration-dotted decoration-1 underline-offset-[5px] transition-colors hover:bg-slate-100",
        focused ? "decoration-slate-400" : "decoration-transparent",
        focused && read && "bg-emerald-50 decoration-emerald-600/60",
        focused && changed && "bg-amber-100 decoration-amber-600/70",
        active && "bg-primary/10 ring-1 ring-primary/40",
        run.bold && "font-bold",
      )}
    >
      {run.text}
    </span>
  );
}

function Paper({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("font-[Arial,Helvetica,sans-serif] text-[14px] leading-[1.75] text-slate-900", className)}>{children}</div>;
}

export type ActeFocus = { scope: "person"; personId: string } | { scope: "household" } | { scope: "company" };

function readingAt(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" }) : null;
}

/**
 * Étape d'une pièce d'état civil (ou du Kbis) : le passage de la comparution qu'elle prouve, chaque valeur
 * cliquable pour la corriger ; ce que la lecture de la pièce a changé, avec de quoi revenir en arrière.
 */
export function ActeStep({ clientId, focus, checks }: { clientId: string; focus: ActeFocus; checks?: string[] }) {
  const ctx = useComparution();
  const [editing, setEditing] = React.useState<FieldRef | null>(null);
  const autoOpened = React.useRef(false);
  const foyer = ctx?.state?.foyers.find((f) => f.clientId === clientId) ?? null;
  const lines = React.useMemo(() => (ctx?.doc?.lines ?? []).filter((line) => line.foyer === clientId), [ctx?.doc, clientId]);

  const isFocus = React.useCallback(
    (ref: FieldRef) =>
      ref.clientId === clientId && (focus.scope === "person" ? ref.scope === "person" && ref.personId === focus.personId : ref.scope === focus.scope),
    [clientId, focus],
  );
  const blanks = lines.flatMap((line) => line.runs.filter((run): run is Extract<Run, { blank: string }> => "blank" in run && !!run.ref && isFocus(run.ref)).map((run) => run.ref!));

  // Un blanc à remplir : le champ est ouvert d'office (une fois).
  React.useEffect(() => {
    if (autoOpened.current || !foyer || blanks.length === 0 || foyer.reading.status === "RUNNING" || foyer.reading.status === "TO_READ") return;
    autoOpened.current = true;
    setEditing(blanks[0]);
  }, [foyer, blanks]);

  if (!ctx) return null;
  if (!foyer) {
    return (
      <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
        {ctx.error ? ctx.error : <Loader2 className="size-4 animate-spin" />}
      </div>
    );
  }

  // Champs de cette pièce : ce que la lecture a corrigé, et ce qu'elle lit autrement que la fiche.
  const fields: Array<{ ref: FieldRef; value: FieldValue }> =
    focus.scope === "person"
      ? Object.entries(foyer.persons.find((p) => p.id === focus.personId)?.fields ?? {}).map(([key, value]) => ({ ref: { clientId, personId: focus.personId, scope: "person", key }, value }))
      : focus.scope === "household"
        ? Object.entries(foyer.household).map(([key, value]) => ({ ref: { clientId, scope: "household", key }, value }))
        : Object.entries(foyer.company ?? {}).map(([key, value]) => ({ ref: { clientId, scope: "company", key }, value }));
  const corrected = fields.filter((f) => f.value.source === "AI" && f.value.previous);
  const disagree = fields.filter((f) => f.value.aiValue);
  const reading = foyer.reading;
  const names = foyer.persons.map((p) => p.name);
  const notes = reading.notes.map((note) => note.replace(/\bP(\d+)\b/g, (m, n) => names[Number(n) - 1] ?? m));
  const lineFocused = (line: Line) => line.runs.some((run) => run.ref && isFocus(run.ref));
  const label = (ref: FieldRef) => fieldSpec(foyer, ref).label;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[12px] font-bold uppercase tracking-[0.07em] text-muted-foreground">Dans l&apos;acte</p>
          <ReadingState foyer={foyer} onReread={() => ctx.reread(clientId)} />
        </div>
        <div className="rounded-xl border bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <Paper>
            {lines.map((line, index) =>
              line.runs.length === 0 ? (
                <div key={index} className="h-2.5" aria-hidden />
              ) : (
                <p key={index} className={cn(!lineFocused(line) && "text-slate-500")}>
                  {line.runs.map((run, i) => (
                    <ActeRun
                      key={i}
                      run={run}
                      foyer={foyer}
                      focused={!!run.ref && isFocus(run.ref)}
                      active={!!editing && !!run.ref && refKey(run.ref) === refKey(editing)}
                      onEdit={setEditing}
                    />
                  ))}
                </p>
              ),
            )}
          </Paper>
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <i className="inline-block size-2.5 rounded-sm bg-emerald-100 ring-1 ring-emerald-300" /> lu dans la pièce
          </span>
          {corrected.length > 0 && (
            <span className="flex items-center gap-1">
              <i className="inline-block size-2.5 rounded-sm bg-amber-100 ring-1 ring-amber-300" /> corrigé d&apos;après la pièce
            </span>
          )}
          <span>Cliquez sur un mot pour le modifier</span>
        </p>
      </div>

      {editing && <FieldEditor key={refKey(editing)} foyer={foyer} fieldRef={editing} onClose={() => setEditing(null)} />}

      {corrected.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[13.5px] text-amber-950">
          <p className="font-semibold">
            {corrected.length} différence{corrected.length > 1 ? "s" : ""} avec le formulaire
          </p>
          {corrected.map(({ ref, value }) => (
            <div key={refKey(ref)} className="flex flex-col gap-1.5">
              <p className="leading-snug">
                {label(ref)} : le client avait écrit « {shown(foyer, ref, value.previous)} », la pièce indique « {shown(foyer, ref, value.value)} ». L&apos;acte reprend
                la pièce.
              </p>
              <button
                type="button"
                disabled={ctx.saving.has(refKey(ref))}
                onClick={() => ctx.save(ref, value.previous ?? null)}
                className="h-8 self-start rounded-lg border border-amber-300 bg-white px-3 text-[13px] font-semibold text-amber-900 hover:bg-amber-100"
              >
                Garder « {shown(foyer, ref, value.previous)} »
              </button>
            </div>
          ))}
        </div>
      )}

      {disagree.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[13.5px] text-amber-950">
          {disagree.map(({ ref, value }) => (
            <div key={refKey(ref)} className="flex flex-col gap-1.5">
              <p className="leading-snug">
                {label(ref)} : la pièce indique « {shown(foyer, ref, value.aiValue)} », l&apos;acte garde « {shown(foyer, ref, value.value)} », saisi à la main.
              </p>
              <button
                type="button"
                disabled={ctx.saving.has(refKey(ref))}
                onClick={() => ctx.save(ref, value.aiValue ?? null)}
                className="h-8 self-start rounded-lg border border-amber-300 bg-white px-3 text-[13px] font-semibold text-amber-900 hover:bg-amber-100"
              >
                Utiliser « {shown(foyer, ref, value.aiValue)} »
              </button>
            </div>
          ))}
        </div>
      )}

      {reading.status === "SUCCEEDED" && corrected.length === 0 && disagree.length === 0 && blanks.length === 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13.5px] text-emerald-950">
          <Check className="mt-0.5 size-4 shrink-0 text-emerald-700" strokeWidth={2.5} />
          Lu dans la pièce : rien ne diffère du dossier.
        </p>
      )}

      {notes.length > 0 && (
        <ul className="flex flex-col gap-1 text-[13px] text-amber-900">
          {notes.map((note, i) => (
            <li key={i} className="flex gap-1.5">
              <span aria-hidden>·</span>
              {note}
            </li>
          ))}
        </ul>
      )}

      {checks && checks.length > 0 && (
        <ul className="flex flex-col gap-1 text-[13.5px] text-muted-foreground">
          {checks.map((check) => (
            <li key={check} className="flex items-start gap-2">
              <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-slate-300" />
              {check}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReadingState({ foyer, onReread }: { foyer: ComparutionFoyer; onReread: () => void }) {
  const { reading } = foyer;
  switch (reading.status) {
    case "TO_READ":
    case "RUNNING":
      return (
        <span className="flex items-center gap-1.5 text-[12px] font-medium text-primary">
          <Loader2 className="size-3.5 animate-spin" />
          Lecture de la pièce…
        </span>
      );
    case "SUCCEEDED":
      return (
        <span className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <ScanText className="size-3.5" />
          Lu le {readingAt(reading.at)}
          <button type="button" onClick={onReread} className="font-medium text-foreground/70 hover:text-foreground hover:underline">
            Relire
          </button>
        </span>
      );
    case "FAILED":
      return (
        <span className="flex items-center gap-1.5 text-[12px] text-red-700">
          Lecture impossible
          <button type="button" onClick={onReread} className="flex items-center gap-1 font-semibold hover:underline">
            <RotateCcw className="size-3" />
            Relancer
          </button>
        </span>
      );
    case "MISSING_DOCUMENTS":
      return <span className="text-[12px] text-muted-foreground">Lecture dès que les pièces sont là</span>;
    default:
      return null;
  }
}

/* -------------------------------------------------------------------------- */
/*                          Fin : la comparution prête                        */
/* -------------------------------------------------------------------------- */

/** Toute la comparution, telle qu'elle partira dans le Word (les blancs en jaune). */
export function ComparutionPreview({ onBlank }: { onBlank?: (ref: FieldRef) => void }) {
  const ctx = useComparution();
  if (!ctx?.doc || !ctx.state) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-muted-foreground">
        {ctx?.error ?? <Loader2 className="size-5 animate-spin" />}
      </div>
    );
  }
  const foyers = new Map(ctx.state.foyers.map((f) => [f.clientId, f]));
  return (
    <article className="mx-auto w-full max-w-[680px] rounded-sm bg-white px-9 py-10 shadow-[0_1px_3px_rgba(15,23,42,0.08),0_10px_30px_-14px_rgba(15,23,42,0.18)] ring-1 ring-black/5 sm:px-12 sm:py-12">
      <Paper>
        {ctx.doc.lines.map((line, index) =>
          line.runs.length === 0 ? (
            <div key={index} className="h-[1.1em]" aria-hidden />
          ) : (
            <p key={index} className={cn("text-justify", line.align === "right" && "text-right", line.bold && "font-bold")}>
              {line.runs.map((run, i) =>
                "blank" in run ? (
                  <ActeRun key={i} run={run} foyer={run.ref ? foyers.get(run.ref.clientId) ?? null : null} focused active={false} onEdit={onBlank} />
                ) : run.bold ? (
                  <b key={i}>{run.text}</b>
                ) : (
                  <React.Fragment key={i}>{run.text}</React.Fragment>
                ),
              )}
            </p>
          ),
        )}
      </Paper>
    </article>
  );
}

/**
 * Panneau de fin : la comparution est prête (ou ce qui manque encore), le récapitulatif, le Word.
 * `pieces` et `legal` : [fait, total].
 */
export function ComparutionEndPanel({ pieces, legal, editing, onEdit }: { pieces: [number, number]; legal: [number, number]; editing: FieldRef | null; onEdit: (ref: FieldRef | null) => void }) {
  const ctx = useComparution();
  if (!ctx) return null;
  const { state, doc } = ctx;
  const blanks = doc?.blanks ?? [];
  const fields = (state?.foyers ?? []).flatMap((foyer) => [
    ...foyer.persons.flatMap((p) => Object.values(p.fields)),
    ...Object.values(foyer.household),
    ...Object.values(foyer.company ?? {}),
  ]);
  const corrected = fields.filter((f) => f.source === "AI" && f.previous).length;
  const manual = fields.filter((f) => f.source === "MANUAL").length;
  const ready = !!doc && blanks.length === 0;
  const editingFoyer = editing ? state?.foyers.find((f) => f.clientId === editing.clientId) ?? null : null;

  const copyText = async () => {
    if (!doc) return;
    const ok = await copyRich(comparutionHtml(doc), comparutionText(doc));
    if (ok) toast.success("Comparution copiée", { duration: 1800 });
    else toast.error("Copie impossible");
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <span
          aria-hidden
          className={cn("flex size-11 items-center justify-center rounded-full", ready ? "bg-emerald-600 text-white" : "bg-amber-100 text-amber-800")}
        >
          {ready ? <Check className="size-5" strokeWidth={3} /> : <FileText className="size-5" />}
        </span>
        <div className="flex flex-col gap-1">
          <h2 className="text-[22px] font-bold leading-tight tracking-tight">{ready ? "La comparution est prête" : "La comparution est presque prête"}</h2>
          <p className="text-[13.5px] leading-snug text-muted-foreground">
            {ready
              ? "Rédigée à partir des pièces vérifiées, selon les modèles de l'étude."
              : `${blanks.length} blanc${blanks.length > 1 ? "s" : ""} à compléter. Vous pouvez aussi télécharger le Word : ${blanks.length > 1 ? "ils y sont surlignés" : "il y est surligné"} en jaune.`}
          </p>
        </div>
      </div>

      {!ready && blanks.length > 0 && state && (
        <ul className="flex flex-col gap-1.5">
          {blanks.map((ref) => {
            const foyer = state.foyers.find((f) => f.clientId === ref.clientId);
            if (!foyer) return null;
            const person = ref.personId ? foyer.persons.find((p) => p.id === ref.personId)?.name : foyer.name;
            const active = !!editing && refKey(editing) === refKey(ref);
            return (
              <li key={refKey(ref)}>
                <button
                  type="button"
                  onClick={() => onEdit(active ? null : ref)}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-[13.5px] transition-colors",
                    active ? "border-amber-400 bg-amber-50" : "hover:border-amber-300 hover:bg-amber-50/60",
                  )}
                >
                  <span className="min-w-0">
                    <span className="font-semibold">{fieldSpec(foyer, ref).label}</span>
                    <span className="text-muted-foreground"> · {person}</span>
                  </span>
                  <span className="shrink-0 text-[12.5px] font-semibold text-amber-800">Compléter</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {editing && editingFoyer && <FieldEditor key={refKey(editing)} foyer={editingFoyer} fieldRef={editing} onClose={() => onEdit(null)} />}

      <dl className="divide-y rounded-xl border text-[13.5px]">
        {[
          ["Pièces vérifiées", `${pieces[0]} / ${pieces[1]}`],
          ...(legal[1] > 0 ? [["Contrôles légaux", `${legal[0]} / ${legal[1]}`]] : []),
          ["Corrigé d'après les pièces", String(corrected)],
          ["Saisi à la main", String(manual)],
        ].map(([label, value]) => (
          <div key={label} className="flex items-center justify-between px-3.5 py-2.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-2">
        <Button asChild className="h-12 gap-2 text-[15px]" disabled={!doc}>
          <a href={`/api/notaire/dossiers/${ctx.assignmentId}/comparution`}>
            <Download className="size-4" />
            Télécharger le Word
          </a>
        </Button>
        {state?.fileName && <p className="text-center text-[12px] text-muted-foreground">{state.fileName}</p>}
        <Button type="button" variant="outline" className="h-10 gap-2" onClick={copyText} disabled={!doc}>
          <Copy className="size-4" />
          Copier le texte
        </Button>
      </div>
    </div>
  );
}

/**
 * Dernière étape du parcours du notaire : à gauche toute la comparution, à droite « La comparution est
 * prête », le Word, et ce qu'il reste à demander aux clients s'il y a quelque chose.
 */
export function ComparutionEndSheet({
  pieces,
  legal,
  requests,
  index,
  steps,
  onClose,
  onPrev,
}: {
  pieces: [number, number];
  legal: [number, number];
  requests: React.ReactNode;
  index: number;
  steps: number;
  onClose: () => void;
  onPrev?: () => void;
}) {
  const [editing, setEditing] = React.useState<FieldRef | null>(null);
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-hidden p-0 sm:max-w-[min(1100px,100vw)]" onKeyDown={stepKeys({ onPrev })}>
        <SheetTitle className="sr-only">Comparution</SheetTitle>
        <SheetDescription className="sr-only">La comparution de l&apos;acte, prête à télécharger en Word</SheetDescription>
        <div className="flex h-full min-h-0 flex-col overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-1 lg:overflow-hidden">
          <div className="shrink-0 bg-slate-100 px-4 py-6 sm:px-8 sm:py-10 lg:min-h-0 lg:overflow-y-auto">
            <ComparutionPreview onBlank={setEditing} />
          </div>
          <div className="flex flex-col lg:min-h-0">
            <div className="flex shrink-0 flex-col gap-2 border-b bg-card px-5 pb-4 pt-4 lg:pr-12 lg:pt-5">
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[12px] font-bold tabular-nums text-white">
                  {index + 1} / {steps}
                </span>
                <span className="text-[12px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">La comparution</span>
              </div>
              <StepRail index={index} total={steps} />
            </div>
            <div className="flex flex-col gap-6 px-5 py-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
              <ComparutionEndPanel pieces={pieces} legal={legal} editing={editing} onEdit={setEditing} />
              {requests}
            </div>
            <div className="flex shrink-0 items-center justify-between gap-2 border-t bg-card px-5 py-3">
              <Button type="button" variant="ghost" className="h-9 gap-1.5 text-muted-foreground" disabled={!onPrev} onClick={onPrev}>
                <ArrowLeft className="size-4" />
                Précédente
              </Button>
              <Button type="button" variant="outline" className="h-9" onClick={onClose}>
                Retour au dossier
              </Button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
