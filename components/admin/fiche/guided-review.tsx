"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, Check, ChevronRight, ClipboardCheck, Play, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ComplementComposer } from "@/components/complements/complement-composer";
import { basketPreselect, type BasketEntry } from "@/components/complements/complement-basket";
import { CheckList } from "@/components/admin/check-list";
import { ComplementItemReview } from "@/components/complements/complement-requests-panel";
import { getMissingFieldAsks, type MissingFieldAsk, type StaffComplementItem } from "@/lib/actions/complement-requests";
import { REASON_LABELS, type ComplementReasonValue } from "@/lib/utils/complement";
import { cn } from "@/lib/utils";
import { RemindRequestButton, Since } from "./fiche-context";
import { PieceSheet, StepRail } from "./piece-sheet";
import { stepKeys } from "@/lib/utils/step-keys";
import type { PieceInfo } from "./piece-cards";
import type { PieceGroup } from "./pieces-section";

/** Lance le parcours depuis n'importe où dans la fiche (carte « À faire avant l'envoi »). */
export const START_REVIEW_EVENT = "fiche:start-review";

/** « Continuer la vérification » une fois commencée (une pièce validée ou une demande envoyée). */
export function reviewButtonLabel(started?: boolean) {
  return started ? "Continuer la vérification" : "Commencer la vérification";
}

export function StartReviewButton({ started, className }: { started?: boolean; className?: string }) {
  return (
    <Button type="button" size="sm" className={cn("h-9 gap-1.5", className)} onClick={() => window.dispatchEvent(new Event(START_REVIEW_EVENT))}>
      <Play className="size-3.5" />
      {reviewButtonLabel(started)}
    </Button>
  );
}

/** Parcours réduit à ce qui manque (pièces manquantes ou incomplètes), puis la fin : la demande prête à envoyer. */
export const START_ASKS_EVENT = "fiche:start-asks";

/** « Vérifier » d'une ligne « à demander » : ouvre le parcours sur les manques, ou directement sur la demande. */
export function VerifyAsksButton({ className }: { className?: string }) {
  return (
    <Button
      type="button"
      size="sm"
      className={cn("h-9 gap-1.5", className)}
      onClick={() => {
        document.getElementById("bloc-pieces")?.scrollIntoView({ behavior: "smooth", block: "start" });
        window.dispatchEvent(new Event(START_ASKS_EVENT));
      }}
    >
      <ClipboardCheck className="size-3.5" />
      Vérifier
    </Button>
  );
}

export interface GuidedItem {
  info: PieceInfo;
  group: PieceGroup;
}

/** Une demande en attente du client, à relancer. */
export interface RelanceInfo {
  requestId: string;
  target: "OWNER" | "TENANT";
  email: string;
  createdAt: string;
  lastSentAt: string;
  sentCount: number;
  what: string;
  labels: string[];
}

/** Une information envoyée par le client en réponse à une demande de l'équipe, à accepter ou refuser. */
export interface AnswerInfo {
  target: "OWNER" | "TENANT";
  item: StaffComplementItem;
}

// Une chose mise de côté pendant la vérification, demandée au client à la fin (panier partagé avec la fiche).
export type { BasketEntry };

/** Diagnostic à demander au propriétaire (même clé que la ligne de la fenêtre « Demander »). */
export interface DiagnosticAsk {
  key: string;
  label: string;
  reason: ComplementReasonValue;
  note: string;
}

/** Diagnostics déjà demandés au propriétaire (en attente, reçus) et à contrôler par l'équipe. */
export interface DiagnosticsProgress {
  waiting: number;
  received: number;
  toControl: number;
}

type Step = { kind: "piece"; key: string } | { kind: "answers" } | { kind: "legal" } | { kind: "end" };

const WHO = { OWNER: "au propriétaire", TENANT: "au locataire" } as const;
const ROLE = { OWNER: "Propriétaire", TENANT: "Locataire" } as const;

/**
 * La vérification : un seul parcours, dans l'ordre où l'équipe travaille, et le même d'où qu'on l'ouvre
 * (« Commencer la vérification », une carte de pièce, « Vérifier → »…).
 * 1. Les pièces (réponses reçues d'abord), la pièce à côté de ce qu'il faut vérifier ;
 *    « À redemander » met la pièce de côté.
 * 2. Les informations manquantes (ce qui sera demandé), les réponses du client, puis les contrôles légaux
 *    que le logiciel ne tranche pas seul. Depuis une ligne « À demander » : seulement les pièces et
 *    informations qui manquent.
 * 3. « Avant de terminer », par personne : ce qu'elle doit déjà envoyer (à relancer) et ce qu'on va lui
 *    demander (une demande par personne, relue avant l'envoi) ; puis la transmission ou la notification
 *    du notaire.
 * Mêmes validations et mêmes demandes que la fiche : rien de nouveau n'est enregistré.
 */
export function GuidedReview({
  items,
  pieceKeys,
  startKey,
  basket,
  setBasket,
  legalChecks,
  legalPending,
  answers,
  relances,
  remind,
  sendButton,
  finish,
  audience = "equipe",
  diagnosticAsks = [],
  diagnosticsProgress,
  diagnostics,
  bailId,
  asksOnly = false,
  formPending = [],
  pieceAside,
  endSheet,
  onExit,
}: {
  /** Parcours du notaire : ce qu'il compare avec chaque pièce (passage de l'acte, données du dossier). */
  pieceAside?: (item: GuidedItem) => React.ReactNode | undefined;
  /** Parcours du notaire : la fin à sa façon (la comparution prête), avec les demandes aux clients dedans. */
  endSheet?: (end: { verified: number; total: number; requests: React.ReactNode; onClose: () => void; onPrev?: () => void; index: number; steps: number }) => React.ReactNode;
  items: GuidedItem[];
  /** Pièces du parcours, figées au départ (une pièce validée reste à sa place). */
  pieceKeys: string[];
  /** Pièce par laquelle on entre dans le parcours (sinon la première). */
  startKey?: string;
  basket: BasketEntry[];
  setBasket: React.Dispatch<React.SetStateAction<BasketEntry[]>>;
  legalChecks?: React.ReactNode;
  legalPending: number;
  answers: AnswerInfo[];
  relances: RelanceInfo[];
  remind?: React.ReactNode;
  sendButton?: React.ReactNode;
  /** Dernier bloc du récapitulatif (par défaut : la transmission au notaire). */
  finish?: { title: string; hint: string };
  /** Qui vérifie : l'équipe (puis transmission au notaire) ou le notaire lui-même (textes adaptés). */
  audience?: "equipe" | "notaire";
  diagnosticAsks?: DiagnosticAsk[];
  diagnosticsProgress?: DiagnosticsProgress;
  diagnostics?: React.ReactNode;
  bailId: string;
  /** Ouvert depuis une ligne « à demander » : seulement les pièces qui manquent, puis la fin (ni réponses ni contrôles). */
  asksOnly?: boolean;
  /** Personnes qui remplissent encore leur formulaire : on les relance, leurs pièces manquantes ne sont pas cochées. */
  formPending?: Array<"OWNER" | "TENANT">;
  onExit: () => void;
}) {
  const steps: Step[] = React.useMemo(
    () => [
      ...pieceKeys.map((key) => ({ kind: "piece" as const, key })),
      ...(answers.length > 0 && !asksOnly ? [{ kind: "answers" as const }] : []),
      ...(legalPending > 0 && legalChecks && !asksOnly ? [{ kind: "legal" as const }] : []),
      { kind: "end" as const },
    ],
    // Le parcours est figé à l'ouverture : valider une étape ne la fait pas disparaître.
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [index, setIndex] = React.useState(() => Math.max(0, startKey ? steps.findIndex((s) => s.kind === "piece" && s.key === startKey) : 0));
  const step = steps[Math.min(index, steps.length - 1)];
  const total = steps.length;
  const prev = index > 0 ? () => setIndex(index - 1) : undefined;
  const next = index < total - 1 ? () => setIndex(index + 1) : undefined;
  const label = `Vérification · étape ${index + 1} sur ${total}`;

  if (step.kind === "piece") {
    const item = items.find((candidate) => candidate.info.row.key === step.key);
    if (item) {
      const key = item.info.requestKey;
      const entry = key ? basket.find((b) => b.key === key) ?? null : null;
      return (
        <PieceSheet
          info={item.info}
          index={index}
          total={total}
          locked={!!item.group.verification?.locked}
          revocable={!!item.group.verification?.revocable}
          editable={item.group.editable}
          complement={item.group.complement}
          bailId={item.group.verification?.bailId ?? item.group.complement?.bailId ?? bailId}
          onClose={onExit}
          onPrev={prev}
          onNext={next}
          extra={item.info.row.kind === "DIAGNOSTICS" ? diagnostics : undefined}
          audience={audience}
          aside={pieceAside?.(item)}
          eyebrow={audience === "notaire" ? item.group.title : undefined}
          // Ce qui part d'office dans la demande de fin (la réponse sur les installations y compris).
          diagnosticsStatus={
            item.info.row.kind === "DIAGNOSTICS"
              ? {
                  asks: diagnosticAsks.map((ask) => ({ label: ask.label, question: !ask.key.includes("DIAGNOSTICS#") })),
                  waiting: diagnosticsProgress?.waiting ?? 0,
                  received: diagnosticsProgress?.received ?? 0,
                  toControl: diagnosticsProgress?.toControl ?? 0,
                  formPending: formPending.includes("OWNER"),
                }
              : undefined
          }
          guided={{
            stepLabel: label,
            // Réponse reçue à refaire : c'est la ligne de la demande qui le montre.
            inBasket: entry && !entry.itemId ? { reason: entry.reason, note: entry.note } : null,
            addToBasket: (reason, note) => {
              if (!key || !item.group.complement) return;
              const target = item.group.complement.target;
              setBasket((current) => [...current.filter((b) => b.key !== key), { key, target, label: `${item.info.label}${item.info.owner ? ` · ${item.info.owner}` : ""}`, reason, note }]);
            },
            removeFromBasket: () => key && setBasket((current) => current.filter((b) => b.key !== key)),
          }}
        />
      );
    }
  }

  if (step.kind === "end" && endSheet) {
    return endSheet({
      verified: items.filter((i) => i.info.state === "ok").length,
      total: items.length,
      onClose: onExit,
      onPrev: prev,
      index,
      steps: total,
      requests: (
        <EndStep
          items={items}
          basket={basket}
          setBasket={setBasket}
          relances={relances}
          remind={remind}
          finish={finish}
          audience={audience}
          diagnosticAsks={diagnosticAsks}
          formPending={formPending}
          bailId={bailId}
          compact
        />
      ),
    });
  }

  return (
    <StepSheet
      rail={audience === "notaire"}
      label={label}
      index={index}
      total={total}
      title={step.kind === "answers" ? "Réponses du client" : step.kind === "legal" ? "Contrôles légaux" : step.kind === "piece" ? "Pièce déjà traitée" : "Avant de terminer"}
      onClose={onExit}
      onPrev={prev}
      onNext={next}
      nextLabel={index === total - 2 ? "Avant de terminer" : "Suivant"}
    >
      {step.kind === "piece" && <p className="text-[14px] text-muted-foreground">Cette pièce a changé depuis le début de la vérification. Passez à la suite.</p>}
      {step.kind === "answers" && (
        <div className="flex flex-col gap-3">
          <p className="text-[14px] text-muted-foreground">
            Les informations corrigées par le client. Acceptez-les pour les écrire dans le dossier, ou redemandez.
          </p>
          {answers.map(({ target, item }) => (
            <div key={item.id} className="flex flex-col gap-2 rounded-xl border bg-card p-3.5">
              <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                Réponse {target === "OWNER" ? "du propriétaire" : "du locataire"}
              </p>
              <ComplementItemReview item={item} target={target} canArchive />
            </div>
          ))}
        </div>
      )}
      {step.kind === "legal" && audience === "notaire" && (
        <div className="flex flex-col gap-3">
          <p className="text-[14px] text-muted-foreground">Calculés à partir des données du dossier. Ce que le logiciel ne tranche pas seul attend votre « Conforme ».</p>
          {legalChecks}
        </div>
      )}
      {step.kind === "legal" && audience !== "notaire" && (
        <div className="flex flex-col gap-3">
          <p className="text-[14px] text-muted-foreground">
            Ce que le logiciel ne peut pas trancher seul. Validez ce qui est conforme (rond à gauche), corrigez le reste avec les boutons de chaque ligne.
          </p>
          <div className="overflow-hidden rounded-xl border bg-card">
            <CheckList>{legalChecks}</CheckList>
          </div>
        </div>
      )}
      {step.kind === "end" && (
        <EndStep
          items={items}
          basket={basket}
          setBasket={setBasket}
          relances={relances}
          remind={remind}
          sendButton={sendButton}
          finish={finish}
          audience={audience}
          diagnosticAsks={diagnosticAsks}
          formPending={formPending}
          bailId={bailId}
        />
      )}
    </StepSheet>
  );
}

/** Une demande sans réponse : ce qui est attendu, depuis quand, ce qui a été fait ; le détail au clic, « Relancer » à droite. */
function RelanceRow({ relance }: { relance: RelanceInfo }) {
  const [open, setOpen] = React.useState(false);
  return (
    <li className="flex flex-col">
      <div className="flex items-center gap-3 px-3 py-2.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="flex min-w-0 flex-1 items-start gap-2 rounded-md text-left hover:opacity-80"
        >
          <ChevronRight className={cn("mt-0.5 size-4 shrink-0 text-amber-700 transition-transform", open && "rotate-90")} />
          <span className="flex min-w-0 flex-col">
            <span className="text-[14px] font-semibold text-amber-950">{relance.what}</span>
            <span className="text-[12.5px] text-amber-900/80">
              Demandée <Since iso={relance.createdAt} />
              {relance.sentCount > 1 ? (
                <>
                  {` · relancée ${relance.sentCount - 1} fois, la dernière `}
                  <Since iso={relance.lastSentAt} />
                </>
              ) : (
                " · jamais relancée"
              )}
            </span>
          </span>
        </button>
        <RemindRequestButton requestId={relance.requestId} email={relance.email} />
      </div>
      {open && (
        <ul className="flex flex-col gap-1 border-t border-amber-200/70 py-2 pl-9 pr-3 text-[13.5px] text-amber-950">
          {relance.labels.map((itemLabel) => (
            <li key={itemLabel} className="flex gap-1.5">
              <span aria-hidden className="text-amber-700">·</span>
              {itemLabel}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function StepSheet({
  rail = false,
  label,
  index,
  total,
  title,
  children,
  onClose,
  onPrev,
  onNext,
  nextLabel,
}: {
  label: string;
  index: number;
  total: number;
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  nextLabel: string;
  rail?: boolean;
}) {
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      {/* Même largeur que les pièces : le panneau ne change pas de taille d'une étape à l'autre. */}
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(1100px,100vw)]"
        onKeyDown={stepKeys({ onPrev, onNext })}
      >
        <div className="flex shrink-0 flex-col gap-2 border-b bg-card px-6 pb-4 pt-5 pr-12">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11.5px] font-bold tabular-nums text-white">
              {index + 1} / {total}
            </span>
            <span className="text-[12px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">{label}</span>
          </div>
          {rail && <StepRail index={index} total={total} />}
          <SheetTitle className="text-[24px] font-bold leading-tight tracking-tight">{title}</SheetTitle>
          <SheetDescription className="sr-only">{label}</SheetDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        <div className="flex shrink-0 items-center justify-between gap-2 border-t bg-card px-6 py-3">
          <Button type="button" variant="outline" className="h-10 gap-1.5" disabled={!onPrev} onClick={onPrev} aria-keyshortcuts="ArrowLeft">
            <ArrowLeft className="size-4" />
            Précédente
          </Button>
          {onNext ? (
            <Button type="button" className="h-10 gap-1.5" onClick={onNext} aria-keyshortcuts="ArrowRight">
              {nextLabel}
              <ArrowRight className="size-4" />
            </Button>
          ) : (
            <Button type="button" variant="outline" className="h-10" onClick={onClose}>
              Fermer
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Une chose à demander à une personne : pièce mise de côté, pièce manquante ou diagnostic. */
type AskLine = { key: string; label: string; detail: string; entry: BasketEntry; info?: boolean };

/**
 * Fin du parcours, par personne : ce qu'elle doit déjà envoyer (à relancer), ce qu'on va lui demander (coché
 * d'avance, une seule demande relue avant l'envoi), puis la transmission ou la notification du notaire.
 */
function EndStep({
  items,
  basket,
  setBasket,
  relances,
  remind,
  sendButton,
  finish = { title: "Transmettre au notaire", hint: "Le bouton s'active quand tout est vérifié et qu'il ne manque rien." },
  audience = "equipe",
  diagnosticAsks = [],
  formPending = [],
  bailId: dossierId,
  compact = false,
}: {
  /** Dans la fin du notaire : seulement ce qu'il reste à demander ou à relancer (rien quand tout est fait). */
  compact?: boolean;
  items: GuidedItem[];
  basket: BasketEntry[];
  setBasket: React.Dispatch<React.SetStateAction<BasketEntry[]>>;
  relances: RelanceInfo[];
  remind?: React.ReactNode;
  sendButton?: React.ReactNode;
  finish?: { title: string; hint: string };
  audience?: "equipe" | "notaire";
  diagnosticAsks?: DiagnosticAsk[];
  formPending?: Array<"OWNER" | "TENANT">;
  bailId?: string;
}) {
  // Décochés par l'équipe, et déjà partis dans une demande : plus proposés.
  const [unchecked, setUnchecked] = React.useState<Set<string>>(() => new Set());
  const [sent, setSent] = React.useState<Set<string>>(() => new Set());
  const [composer, setComposer] = React.useState<"OWNER" | "TENANT" | null>(null);
  const bailId = items.find((i) => i.group.complement)?.group.complement?.bailId ?? dossierId;
  // Informations manquantes (mêmes règles que la fenêtre « Demander ») : relues à chaque arrivée sur cette étape,
  // donc aussi celles qu'une modification faite pendant la vérification vient de rendre obligatoires.
  const [fieldAsks, setFieldAsks] = React.useState<Record<"OWNER" | "TENANT", MissingFieldAsk[]> | null>(null);
  const [fieldsRun, setFieldsRun] = React.useState(0);
  React.useEffect(() => {
    if (!bailId) return;
    let cancelled = false;
    getMissingFieldAsks(bailId).then((result) => {
      if (!cancelled && result.success) setFieldAsks(result.data);
    });
    return () => {
      cancelled = true;
    };
  }, [bailId, fieldsRun]);

  const verified = items.filter((i) => i.info.state === "ok").length;
  const toCheck = items.filter((i) => (i.info.state === "todo" || i.info.state === "received") && !basket.some((b) => b.key === i.info.requestKey)).length;

  const linesFor = (target: "OWNER" | "TENANT"): AskLine[] => {
    const lines: AskLine[] = basket
      .filter((b) => b.target === target)
      .map((b) => ({ key: b.key, label: b.label, detail: [b.itemId ? "à refaire" : null, REASON_LABELS[b.reason].toLowerCase(), b.note ? `« ${b.note} »` : ""].filter(Boolean).join(" · "), entry: b, info: b.type === "FIELD" }));
    // Formulaire pas encore envoyé : ses pièces manquantes y sont déjà demandées, on le relance (plus haut).
    for (const m of formPending.includes(target) ? [] : items) {
      const key = m.info.requestKey;
      // Diagnostics incomplets : chaque diagnostic manquant part déjà, nommé, avec les diagnostics à demander.
      if (m.info.state !== "missing" || m.info.row.incomplete || !key || m.group.complement?.target !== target || lines.some((l) => l.key === key)) continue;
      const label = `${m.info.label}${m.info.owner ? ` · ${m.info.owner}` : ""}`;
      lines.push({ key, label, detail: "manquante", entry: { key, target, label, reason: "MISSING", note: "" } });
    }
    for (const ask of fieldAsks?.[target] ?? []) {
      if (lines.some((l) => l.key === ask.key)) continue;
      lines.push({ key: ask.key, label: ask.label, detail: ask.detail, entry: { key: ask.key, target, label: ask.label, reason: "MISSING", note: "" }, info: true });
    }
    if (target === "OWNER") {
      for (const d of diagnosticAsks) {
        if (lines.some((l) => l.key === d.key)) continue;
        lines.push({ key: d.key, label: d.label, detail: REASON_LABELS[d.reason].toLowerCase(), entry: { ...d, target } });
      }
    }
    return lines.filter((line) => !sent.has(line.key));
  };
  const entriesFor = (target: "OWNER" | "TENANT") =>
    linesFor(target)
      .filter((l) => !unchecked.has(l.key))
      .map((l) => l.entry);

  // Personnes à qui on peut écrire, et celles dont on attend déjà quelque chose.
  const targets = (["OWNER", "TENANT"] as const).filter(
    (target) => items.some((i) => i.group.complement?.target === target) || relances.some((r) => r.target === target) || (fieldAsks?.[target].length ?? 0) > 0,
  );
  const nameOf = (target: "OWNER" | "TENANT") => items.find((i) => i.group.complement?.target === target)?.group.name;
  const toAsk = targets.reduce((n, t) => n + entriesFor(t).length, 0);

  const summary = [
    `${verified} pièce${verified > 1 ? "s" : ""} vérifiée${verified > 1 ? "s" : ""}`,
    toAsk > 0 ? `${toAsk} chose${toAsk > 1 ? "s" : ""} à demander` : null,
    relances.length > 0 ? `${relances.length} demande${relances.length > 1 ? "s" : ""} en attente` : null,
    toCheck > 0 ? `${toCheck} encore à vérifier` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const toggle = (key: string, checked: boolean) =>
    setUnchecked((current) => {
      const nextSet = new Set(current);
      if (checked) nextSet.delete(key);
      else nextSet.add(key);
      return nextSet;
    });

  // Fin du notaire : seulement les personnes à qui demander ou relancer quelque chose.
  const shownTargets = compact ? targets.filter((target) => linesFor(target).length > 0 || relances.some((r) => r.target === target)) : targets;
  if (compact && shownTargets.length === 0 && !remind) return null;

  return (
    <div className={cn("flex flex-col gap-4", compact && "border-t pt-5")}>
      {compact ? <h3 className="text-[15px] font-semibold">À demander aux clients</h3> : <p className="text-[14px] text-muted-foreground">{summary}</p>}

      {remind && <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3">{remind}</div>}

      {shownTargets.map((target) => {
        const lines = linesFor(target);
        const entries = entriesFor(target);
        const waiting = relances.filter((r) => r.target === target);
        const name = nameOf(target);
        const canAsk = items.some((i) => i.group.complement?.target === target) || (fieldAsks?.[target].length ?? 0) > 0;
        const idle = lines.length === 0 && waiting.length === 0;
        return (
          <section key={target} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <div className="flex items-center gap-3">
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[13px] font-semibold text-primary">
                {initials(name) || ROLE[target][0]}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[15px] font-semibold">{name || ROLE[target]}</span>
                <span className="text-[12.5px] text-muted-foreground">{ROLE[target]}</span>
              </span>
              {idle && (
                <span className="flex shrink-0 items-center gap-1 text-[13px] font-medium text-green-700">
                  <Check className="size-4" strokeWidth={2.5} />
                  Rien à lui demander
                </span>
              )}
            </div>

            {waiting.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className="text-[12.5px] font-medium text-muted-foreground">Doit déjà nous envoyer</p>
                <ul className="flex flex-col divide-y divide-amber-200/70 overflow-hidden rounded-lg border border-amber-200 bg-amber-50/70">
                  {waiting.map((relance) => (
                    <RelanceRow key={relance.requestId} relance={relance} />
                  ))}
                </ul>
              </div>
            )}

            {lines.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-[12.5px] font-medium text-muted-foreground">À lui demander</p>
                {/* Pièces, puis informations : tout part dans la même demande. */}
                {[
                  { title: "Pièces", list: lines.filter((line) => !line.info) },
                  { title: "Informations", list: lines.filter((line) => line.info) },
                ]
                  .filter((group) => group.list.length > 0)
                  .map((group, _, groups) => (
                    <div key={group.title} className="flex flex-col gap-0.5">
                      {groups.length > 1 && (
                        <p className="px-1 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground/80">
                          {group.title} · {group.list.length}
                        </p>
                      )}
                      <ul className="flex flex-col gap-0.5">
                        {group.list.map((line) => (
                          <li key={line.key}>
                            <label className="flex cursor-pointer items-start gap-2.5 rounded-md px-1 py-1 text-[14px] hover:bg-muted/60">
                              <input
                                type="checkbox"
                                className="mt-[3px] size-4 shrink-0 accent-primary"
                                checked={!unchecked.has(line.key)}
                                onChange={(event) => toggle(line.key, event.target.checked)}
                              />
                              <span className="flex min-w-0 flex-col">
                                <span className="font-medium leading-snug">{line.label}</span>
                                <span className="text-[12.5px] leading-snug text-muted-foreground">{line.detail}</span>
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </div>
            )}

            {canAsk && bailId && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {entries.length > 0 ? (
                  <Button type="button" className="h-10 gap-1.5" onClick={() => setComposer(target)}>
                    <Send className="size-4" />
                    Demander {WHO[target]} ({entries.length})
                  </Button>
                ) : (
                  <button type="button" className="text-[13px] font-medium text-primary hover:underline" onClick={() => setComposer(target)}>
                    Demander une information {WHO[target]}
                  </button>
                )}
                {entries.length > 0 && <span className="text-[12.5px] text-muted-foreground">Vous relisez l&apos;e-mail avant l&apos;envoi.</span>}
              </div>
            )}
          </section>
        );
      })}

      {!compact && toAsk === 0 && relances.length === 0 && !sendButton && (
        <p className="flex items-center gap-2 text-[14.5px] font-medium text-green-800">
          <ClipboardCheck className="size-5" />
          {audience === "notaire" && toCheck === 0 ? "Toutes les pièces sont vérifiées : votre vérification est terminée." : "Rien à demander : vous pouvez fermer."}
        </p>
      )}

      {sendButton && (
        <section className="flex flex-col gap-2 border-t pt-4">
          <h3 className="text-[16px] font-semibold">{finish.title}</h3>
          <p className="text-[13.5px] text-muted-foreground">{finish.hint}</p>
          <div className="w-fit">{sendButton}</div>
        </section>
      )}

      {composer && bailId && (
        <ComplementComposer
          bailId={bailId}
          target={composer}
          open
          onOpenChange={(open) => !open && setComposer(null)}
          preselect={basketPreselect(entriesFor(composer))}
          onSent={(keys) => {
            setBasket((current) => current.filter((b) => !keys.includes(b.key)));
            setSent((current) => new Set([...current, ...keys]));
            setComposer(null);
            setFieldsRun((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}

function initials(name?: string) {
  if (!name) return "";
  const words = name.split(/[\s-]+/).filter((w) => /^\p{L}/u.test(w));
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}
