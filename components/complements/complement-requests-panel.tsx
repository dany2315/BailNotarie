"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Archive, ArrowRight, Check, Clock3, Eye, Loader2, RotateCcw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CheckSection, StateChip } from "@/components/admin/check-list";
import { DocumentViewer } from "@/components/leases/document-viewer";
import { documentKindLabels } from "@/lib/utils/document-labels";
import {
  acceptComplementRequest,
  cancelComplementRequest,
  remindComplementRequest,
  reviewComplementItem,
  type StaffComplementItem,
  type StaffComplementRequest,
} from "@/lib/actions/complement-requests";
import { COMPLEMENT_NOTE_MAX, FIELD_REDO_REASONS, REASON_LABELS, REDO_REASONS, type ComplementReasonValue } from "@/lib/utils/complement";
import { cn } from "@/lib/utils";
import { QuickRemind } from "@/components/complements/complement-remind-dialog";
import { PieceThumb } from "@/components/admin/fiche/piece-thumb";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" });

/** Pour chaque ancien fichier : remplacé par la nouvelle pièce (corbeille du dossier) ou gardé. */
type OldFileChoice = Record<string, "replace" | "keep">;
type ReplaceableDoc = StaffComplementItem["replaceable"][number];
const REPLACE_HINT = "Remplacée, l'ancienne pièce va dans la corbeille du dossier : rien n'est effacé, vous pourrez la rouvrir.";
const allChosen = (docs: ReplaceableDoc[], choice: OldFileChoice) => docs.every((doc) => !!choice[doc.id]);
const toReplace = (choice: OldFileChoice) => Object.entries(choice).filter(([, value]) => value === "replace").map(([id]) => id);

/** L'ancien fichier en miniature (clic : l'ouvrir), avec sa date. */
function OldFileLine({ doc, kind, index }: { doc: ReplaceableDoc; kind: string; index?: number }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      <DocumentViewer
        document={{ id: doc.id, kind, fileKey: doc.fileKey, mimeType: doc.mimeType, label: doc.label } as any}
        documentKindLabels={documentKindLabels}
      >
        <button
          type="button"
          className="relative block h-[52px] w-[40px] shrink-0 overflow-hidden rounded-md border bg-muted/40 hover:ring-2 hover:ring-primary/40"
          aria-label="Voir l'ancien fichier"
        >
          <PieceThumb doc={doc as any} width={40} className="size-full" />
        </button>
      </DocumentViewer>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[13.5px] font-semibold">Ancien fichier{index != null ? ` ${index + 1}` : ""}</span>
        <span className="truncate text-[12.5px] text-muted-foreground">
          reçu le {fmtDay(doc.createdAt)}
          {doc.suggested ? " · celui qui a été redemandé" : ""}
        </span>
      </span>
    </span>
  );
}

/** Plusieurs anciens fichiers : « Remplacer » ou « Garder » pour chacun, rien de choisi d'avance. */
function OldFilesChoice({
  docs,
  kind,
  value,
  onChange,
  disabled,
}: {
  docs: ReplaceableDoc[];
  kind: string;
  value: OldFileChoice;
  onChange: React.Dispatch<React.SetStateAction<OldFileChoice>>;
  disabled?: boolean;
}) {
  return (
    <ul className="flex flex-col divide-y rounded-lg border">
      {docs.map((doc, index) => (
        <li key={doc.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
          <OldFileLine doc={doc} kind={kind} index={docs.length > 1 ? index : undefined} />
          <span role="radiogroup" aria-label="Que faire de ce fichier" className="flex shrink-0 rounded-lg border bg-muted/40 p-0.5">
            {(["replace", "keep"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={value[doc.id] === option}
                disabled={disabled}
                onClick={() => onChange((current) => ({ ...current, [doc.id]: option }))}
                className={cn(
                  "h-8 rounded-md px-3 text-[13px] font-semibold transition-colors",
                  value[doc.id] === option
                    ? option === "replace"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option === "replace" ? "Remplacer" : "Garder"}
              </button>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

type FieldConflict = Array<{ label: string; before: string; after: string }>;

/**
 * Demandes de pièces en cours du dossier : ce qui est attendu, ce qui est arrivé, et la décision de l'équipe.
 * `canArchive` (équipe, et notaire sur ses propres demandes) : en acceptant une pièce, choisir les anciennes
 * pièces à retirer.
 */
export function ComplementRequestsPanel({
  requests,
  locked = false,
  canArchive = false,
  sentLabel,
  teamReadOnly = false,
  lockNotaire = false,
}: {
  requests: StaffComplementRequest[];
  locked?: boolean;
  canArchive?: boolean;
  /** Texte d'envoi et de relances à la place du compte global (le notaire ne voit que ses propres relances). */
  sentLabel?: (request: StaffComplementRequest) => string;
  /** Espace notaire : les demandes de l'équipe sont affichées en lecture seule, avec le badge « Par l'équipe BailNotarie ». */
  teamReadOnly?: boolean;
  /** Fiche de l'équipe : les demandes du notaire sont affichées en lecture seule (c'est lui qui les contrôle). */
  lockNotaire?: boolean;
}) {
  return (
    <>
      {requests.map((request) => (
        <RequestCard
          key={request.id}
          request={request}
          locked={locked || (teamReadOnly && request.origin === "TEAM") || (lockNotaire && request.origin === "NOTAIRE")}
          teamBadge={teamReadOnly && request.origin === "TEAM"}
          canArchive={canArchive}
          sentLabel={sentLabel}
        />
      ))}
    </>
  );
}

/**
 * Une ligne de demande seule, avec les mêmes boutons que dans sa carte (accepter, choisir les
 * anciennes pièces à retirer, redemander). Sert au contrôle guidé de la fiche dossier.
 */
export function ComplementItemReview({ item, locked = false, canArchive = false }: { item: StaffComplementItem; locked?: boolean; canArchive?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (key: string, action: () => Promise<{ success: true } | { success: false; error: string }>, done: string) => {
    setBusy(key);
    const result = await action();
    setBusy(null);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success(done);
    router.refresh();
  };
  return (
    <ul className="flex flex-col overflow-hidden rounded-lg border bg-card [&>li]:px-3.5">
      <ItemRow item={item} locked={locked} busy={busy} run={run} canArchive={canArchive} />
    </ul>
  );
}

function RequestCard({
  request,
  locked,
  canArchive,
  sentLabel,
  teamBadge = false,
}: {
  request: StaffComplementRequest;
  locked: boolean;
  canArchive: boolean;
  sentLabel?: (request: StaffComplementRequest) => string;
  teamBadge?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = React.useState(false);
  // « Tout accepter » : les nouvelles pièces qui ont d'anciens fichiers passent d'abord par le choix « Remplacer / Garder ».
  const [acceptingAll, setAcceptingAll] = React.useState(false);
  const [choices, setChoices] = React.useState<OldFileChoice>({});
  const withOldFiles = canArchive
    ? request.items.filter((item) => item.status === "PROVIDED" && item.type !== "FIELD" && item.replaceable.length > 0)
    : [];
  const toReview = request.items.filter((item) => item.status === "PROVIDED").length;
  const waiting = request.items.filter((item) => item.status === "PENDING").length;
  const who = request.target === "OWNER" ? "propriétaire" : "locataire";
  const hasFields = request.items.some((item) => item.type === "FIELD");
  const hasPieces = request.items.some((item) => item.type !== "FIELD");
  const what = hasFields && hasPieces ? "Pièces et informations demandées" : hasFields ? "Informations demandées" : "Pièces demandées";

  const run = async (key: string, action: () => Promise<{ success: true } | { success: false; error: string }>, done: string) => {
    setBusy(key);
    const result = await action();
    setBusy(null);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success(done);
    router.refresh();
  };

  const sent = sentLabel
    ? sentLabel(request)
    : `Envoyée le ${fmtDay(request.createdAt)}${request.sentCount > 1 ? `, relancée ${request.sentCount - 1} fois (dernière le ${fmtDay(request.lastSentAt)})` : ""}`;

  return (
    <>
    <CheckSection
      id={`demande-${request.id}`}
      title={`${what}${request.origin === "NOTAIRE" ? " par le notaire" : ""} au ${who}`}
      subtitle={`${request.recipientName} · ${request.submittedAt ? `réponse reçue le ${fmtDay(request.submittedAt)}` : sent}`}
      headerRight={
        <span className="flex flex-wrap items-center justify-end gap-1.5">
        {teamBadge && (
          <StateChip tone="neutral" className="bg-slate-100 text-slate-700">
            Par l&apos;équipe BailNotarie
          </StateChip>
        )}
        {request.status === "ACCEPTED" ? (
          <StateChip tone="neutral" className="bg-green-100 text-green-800">
            Terminée
          </StateChip>
        ) : request.status === "SUBMITTED" ? (
          <StateChip tone="neutral" className="bg-blue-100 text-blue-800">
            À vérifier · {toReview}
          </StateChip>
        ) : (
          <StateChip tone="neutral" className="bg-amber-100 text-amber-900">
            En attente du client
          </StateChip>
        )}
        </span>
      }
      footer={
        locked || request.status === "ACCEPTED" ? undefined : request.status === "SUBMITTED" || (toReview > 0 && waiting === 0) ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              className="h-10 gap-1.5 max-sm:flex-1"
              disabled={!!busy || toReview === 0}
              onClick={() =>
                withOldFiles.length > 0
                  ? (setChoices({}), setAcceptingAll(true))
                  : run("accept-all", () => acceptComplementRequest({ requestId: request.id }), "Tout est accepté")
              }
            >
              {busy === "accept-all" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              Tout accepter
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {confirmCancel ? (
              <span className="flex flex-wrap items-center gap-2 text-[13px]">
                Annuler la demande ?
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  className="h-9"
                  disabled={!!busy}
                  onClick={() => run("cancel", () => cancelComplementRequest({ requestId: request.id }), "Demande annulée")}
                >
                  {busy === "cancel" && <Loader2 className="size-3.5 animate-spin" />}
                  Oui, annuler
                </Button>
                <Button type="button" size="sm" variant="ghost" className="h-9" onClick={() => setConfirmCancel(false)}>
                  Non
                </Button>
              </span>
            ) : (
              <Button type="button" variant="ghost" className="h-10 text-muted-foreground" onClick={() => setConfirmCancel(true)}>
                Annuler la demande
              </Button>
            )}
            <QuickRemind requestId={request.id} className="h-10" />
          </div>
        )
      }
    >
      <ul className="flex flex-col divide-y">
        {request.items.map((item) => (
          <ItemRow key={item.id} item={item} locked={locked} busy={busy} run={run} canArchive={canArchive} />
        ))}
      </ul>
    </CheckSection>
    {acceptingAll && (
      <Dialog open onOpenChange={(open) => !busy && setAcceptingAll(open)}>
        <DialogContent className="flex max-h-[min(92dvh,760px)] flex-col gap-4 overflow-hidden sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Tout accepter</DialogTitle>
            <DialogDescription>Pour chaque nouvelle pièce, dites si elle remplace l&apos;ancienne. {REPLACE_HINT}</DialogDescription>
          </DialogHeader>
          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1">
            {withOldFiles.map((item) => (
              <div key={item.id} className="flex flex-col gap-1.5">
                <p className="text-[14px] font-semibold">{item.label}</p>
                <OldFilesChoice docs={item.replaceable} kind={item.kind} value={choices} onChange={setChoices} disabled={!!busy} />
              </div>
            ))}
            {toReview > withOldFiles.length && (
              <p className="text-[12.5px] text-muted-foreground">
                {toReview - withOldFiles.length === 1 ? "L'autre réponse est acceptée" : `Les ${toReview - withOldFiles.length} autres réponses sont acceptées`} en même temps.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={!!busy} onClick={() => setAcceptingAll(false)}>
              Annuler
            </Button>
            <Button
              type="button"
              className="gap-1.5"
              disabled={!!busy || !withOldFiles.every((item) => allChosen(item.replaceable, choices))}
              onClick={() =>
                run(
                  "accept-all",
                  async () => {
                    const errors: string[] = [];
                    for (const item of withOldFiles) {
                      const ids = item.replaceable.filter((doc) => choices[doc.id] === "replace").map((doc) => doc.id);
                      const result = await reviewComplementItem({ itemId: item.id, decision: "accept", archiveDocumentIds: ids });
                      if (!result.success) errors.push(`${item.label} : ${result.error}`);
                    }
                    if (toReview > withOldFiles.length) {
                      const rest = await acceptComplementRequest({ requestId: request.id });
                      if (!rest.success) errors.push(rest.error);
                    }
                    if (errors.length > 0) return { success: false as const, error: errors.join(" ; ") };
                    setAcceptingAll(false);
                    return { success: true as const };
                  },
                  "Tout est accepté",
                )
              }
            >
              {busy === "accept-all" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              {withOldFiles.every((item) => allChosen(item.replaceable, choices)) ? "Tout accepter" : "Choisissez pour chaque fichier"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )}
    </>
  );
}

function ItemRow({
  item,
  locked,
  busy,
  run,
  canArchive,
}: {
  item: StaffComplementItem;
  locked: boolean;
  busy: string | null;
  run: (key: string, action: () => Promise<{ success: true } | { success: false; error: string }>, done: string) => Promise<void>;
  canArchive: boolean;
}) {
  const field = item.type === "FIELD";
  const reasons = field ? FIELD_REDO_REASONS : REDO_REASONS;
  const [redo, setRedo] = React.useState(false);
  const [reason, setReason] = React.useState<ComplementReasonValue>(reasons[0]);
  const [note, setNote] = React.useState("");
  const provided = item.status === "PROVIDED";
  // Pièce : pour chaque ancien fichier, « Remplacer » (corbeille du dossier) ou « Garder ». Rien n'est choisi d'avance.
  const offersArchive = !field && canArchive && item.replaceable.length > 0;
  const [choosing, setChoosing] = React.useState(false);
  const [choice, setChoice] = React.useState<OldFileChoice>({});
  const [picked, setPicked] = React.useState<"replace" | "keep" | null>(null);
  // Information : le dossier a changé depuis la réponse du client (valeur lors de la réponse → valeur actuelle).
  const [conflict, setConflict] = React.useState<FieldConflict | null>(null);

  const accept = (options: { archiveDocumentIds?: string[]; confirmConflict?: boolean } = {}) =>
    run(
      `accept-${item.id}`,
      async () => {
        const result = await reviewComplementItem({ itemId: item.id, decision: "accept", ...options });
        if (!result.success && result.conflict) {
          setConflict(result.conflict);
          return { success: false as const, error: result.error };
        }
        if (result.success) {
          setConflict(null);
          setChoosing(false);
        }
        return result;
      },
      field
        ? "Information acceptée et enregistrée dans le dossier"
        : options.archiveDocumentIds?.length
          ? "Pièce acceptée, anciennes pièces archivées"
          : "Pièce acceptée",
    );

  return (
    <li className="grid grid-cols-[22px_minmax(0,1fr)] gap-x-3 gap-y-2.5 px-5 py-3.5">
      <span
        aria-hidden
        className={cn(
          "mt-0.5 flex size-[22px] items-center justify-center rounded-full",
          item.status === "ACCEPTED" && "bg-green-100 text-green-800",
          provided && "bg-blue-100 text-blue-800",
          item.status === "PENDING" && "border-2 border-slate-300 text-slate-400",
        )}
      >
        {item.status === "ACCEPTED" ? <Check className="size-3.5" strokeWidth={3} /> : provided ? <Eye className="size-3" /> : <Clock3 className="size-3" />}
      </span>

      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[14.5px] font-semibold leading-snug">{item.label}</span>
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11.5px] font-semibold text-slate-600">{REASON_LABELS[item.reason]}</span>
        </div>
        {item.note && <p className="text-[13px] leading-relaxed text-muted-foreground">« {item.note} »</p>}
        <p
          className={cn(
            "text-[13px]",
            item.status === "ACCEPTED" ? "text-green-800" : provided ? "font-semibold text-blue-800" : "text-muted-foreground",
          )}
        >
          {item.status === "ACCEPTED"
            ? "Acceptée"
            : provided
              ? field
                ? item.proposal
                  ? "Renseignée · à vérifier (sera enregistrée dans le dossier quand vous l'accepterez)"
                  : "Renseignée · à vérifier (déjà enregistrée dans le dossier)"
                : `Reçue${item.sameFile ? " dans le même fichier que d'autres diagnostics" : ""} · à vérifier${item.replaceable.length > 0 ? " · vous choisirez en l'acceptant les anciennes pièces à retirer" : ""}`
              : item.automatic
                ? "En attente du client · demandée d'elle-même après une de ses réponses"
                : "En attente du client"}
        </p>

        {field && item.changes.length > 0 && (
          <dl className="grid grid-cols-1 gap-1.5 rounded-lg border bg-muted/20 px-3 py-2.5 text-[13px] sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] sm:gap-x-3">
            {item.changes.map((change) => (
              <React.Fragment key={change.label}>
                <dt className="font-medium text-muted-foreground">{change.label}</dt>
                <dd className="flex min-w-0 flex-wrap items-center gap-x-1.5">
                  <span className="text-muted-foreground line-through decoration-slate-300">{change.before}</span>
                  <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="font-semibold">{change.after}</span>
                </dd>
              </React.Fragment>
            ))}
          </dl>
        )}
        {field && provided && item.changes.length === 0 && <p className="text-[13px] text-muted-foreground">Le client a confirmé les valeurs, sans rien changer.</p>}

        {item.documents.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {item.documents.map((doc) => (
              <DocumentViewer
                key={doc.id}
                document={{ id: doc.id, kind: item.kind, fileKey: doc.fileKey, mimeType: doc.mimeType, label: doc.label } as any}
                documentKindLabels={documentKindLabels}
              >
                <Button type="button" variant="outline" size="sm" className="h-9 max-w-full gap-1.5">
                  <Eye className="size-4 shrink-0" />
                  <span className="truncate">Voir le fichier{item.documents.length > 1 ? ` ${item.documents.indexOf(doc) + 1}` : ""}</span>
                </Button>
              </DocumentViewer>
            ))}
          </div>
        )}

        {conflict && provided && !locked && (
          <div className="flex flex-col gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3">
            <p className="flex items-start gap-2 text-[13px] font-semibold text-amber-900">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              Le dossier a été modifié depuis la réponse du client.
            </p>
            <dl className="grid grid-cols-1 gap-1.5 text-[13px] sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] sm:gap-x-3">
              {conflict.map((change) => (
                <React.Fragment key={change.label}>
                  <dt className="font-medium text-amber-900/80">{change.label}</dt>
                  <dd className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-amber-950">
                    <span>lors de la réponse : {change.before || "vide"}</span>
                    <ArrowRight className="size-3.5 shrink-0" />
                    <span className="font-semibold">aujourd&apos;hui : {change.after || "vide"}</span>
                  </dd>
                </React.Fragment>
              ))}
            </dl>
            <p className="text-[13px] text-amber-900">
              Accepter remplacera la valeur actuelle par la réponse du client. Sinon, laissez la ligne telle quelle ou redemandez-la.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" className="h-9" disabled={!!busy} onClick={() => setConflict(null)}>
                Ne rien changer
              </Button>
              <Button type="button" size="sm" className="h-9 gap-1.5" disabled={!!busy} onClick={() => accept({ confirmConflict: true })}>
                {busy === `accept-${item.id}` && <Loader2 className="size-3.5 animate-spin" />}
                Appliquer la réponse du client
              </Button>
            </div>
          </div>
        )}

        {choosing && provided && !locked && (
          <div className="flex flex-col gap-3 rounded-xl border bg-card p-3.5 shadow-sm">
            <div className="flex flex-col gap-0.5">
              <p className="text-[14px] font-semibold">
                {item.replaceable.length > 1 ? "Que faire des anciens fichiers ?" : "La nouvelle pièce remplace-t-elle l'ancienne ?"}
              </p>
              <p className="text-[12.5px] text-muted-foreground">{REPLACE_HINT}</p>
            </div>
            {item.replaceable.length === 1 ? (
              <>
                <OldFileLine doc={item.replaceable[0]} kind={item.kind} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button
                    type="button"
                    className="h-10 gap-1.5"
                    disabled={!!busy}
                    onClick={() => {
                      setPicked("replace");
                      accept({ archiveDocumentIds: [item.replaceable[0].id] });
                    }}
                  >
                    {busy && picked === "replace" ? <Loader2 className="size-4 animate-spin" /> : <Archive className="size-4" />}
                    Oui, remplacer l&apos;ancienne
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 gap-1.5"
                    disabled={!!busy}
                    onClick={() => {
                      setPicked("keep");
                      accept({ archiveDocumentIds: [] });
                    }}
                  >
                    {busy && picked === "keep" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                    Non, garder les deux
                  </Button>
                </div>
              </>
            ) : (
              <>
                <OldFilesChoice docs={item.replaceable} kind={item.kind} value={choice} onChange={setChoice} disabled={!!busy} />
                <Button
                  type="button"
                  className="h-10 gap-1.5 sm:w-fit sm:self-end"
                  disabled={!!busy || !allChosen(item.replaceable, choice)}
                  onClick={() => accept({ archiveDocumentIds: toReplace(choice) })}
                >
                  {busy === `accept-${item.id}` ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                  {allChosen(item.replaceable, choice) ? "Accepter la nouvelle pièce" : "Choisissez pour chaque fichier"}
                </Button>
              </>
            )}
            <button type="button" className="w-fit text-[13px] font-medium text-muted-foreground hover:underline" disabled={!!busy} onClick={() => setChoosing(false)}>
              Annuler
            </button>
          </div>
        )}

        {provided && !locked && !redo && !choosing && !conflict && (
          <div className="flex flex-wrap gap-2 pt-0.5">
            <Button
              type="button"
              size="sm"
              className="h-9 gap-1.5"
              disabled={!!busy}
              onClick={() => (offersArchive ? setChoosing(true) : accept())}
            >
              {busy === `accept-${item.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
              Accepter
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5" disabled={!!busy} onClick={() => setRedo(true)}>
              <RotateCcw className="size-3.5" />
              Redemander
            </Button>
          </div>
        )}

        {redo && (
          <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/30 p-3">
            <div role="radiogroup" aria-label="Motif" className="flex flex-wrap gap-1.5">
              {reasons.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={reason === value}
                  onClick={() => setReason(value)}
                  className={cn(
                    "h-8 rounded-full border px-3 text-[12.5px] font-semibold transition-colors",
                    reason === value ? "border-blue-600 bg-blue-600 text-white" : "border-border bg-background text-foreground/80 hover:border-foreground/30",
                  )}
                >
                  {REASON_LABELS[value]}
                </button>
              ))}
            </div>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={COMPLEMENT_NOTE_MAX}
              rows={2}
              placeholder="Précision pour le client (facultatif)"
              className="w-full resize-y rounded-md border bg-background px-3 py-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" className="h-9" disabled={!!busy} onClick={() => setRedo(false)}>
                Annuler
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-9 gap-1.5"
                disabled={!!busy}
                onClick={() =>
                  run(
                    `redo-${item.id}`,
                    () => reviewComplementItem({ itemId: item.id, decision: "redo", reason, note: note.trim() || undefined }),
                    field ? "Information redemandée : le client a reçu un e-mail" : "Pièce redemandée : le client a reçu un e-mail",
                  )
                }
              >
                {busy === `redo-${item.id}` && <Loader2 className="size-3.5 animate-spin" />}
                Redemander au client
              </Button>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}
