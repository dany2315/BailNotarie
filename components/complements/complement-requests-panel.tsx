"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Archive, ArrowRight, Check, Clock3, Eye, Loader2, RotateCcw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StateChip } from "@/components/admin/check-list";
import { BasketBar, useComplementBasket } from "@/components/complements/complement-basket";
import { DocumentViewer } from "@/components/leases/document-viewer";
import { documentKindLabels } from "@/lib/utils/document-labels";
import {
  cancelComplementRequest,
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
    <span className="flex min-w-[12rem] flex-1 items-center gap-3">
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
    <ul className="flex flex-col divide-y rounded-lg border bg-card">
      {docs.map((doc, index) => (
        <li key={doc.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
          <OldFileLine doc={doc} kind={kind} index={docs.length > 1 ? index : undefined} />
          <span role="radiogroup" aria-label="Que faire de ce fichier" className="flex shrink-0 gap-1.5">
            {(["replace", "keep"] as const).map((option) => {
              const on = value[doc.id] === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={disabled}
                  onClick={() => onChange((current) => ({ ...current, [doc.id]: option }))}
                  className={cn(
                    "inline-flex h-8 items-center gap-1 rounded-md border px-3 text-[13px] font-semibold transition-colors",
                    on
                      ? option === "replace"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-slate-800 bg-slate-800 text-white"
                      : "border-border bg-background text-foreground hover:border-foreground/40",
                  )}
                >
                  {on && <Check className="size-3.5" strokeWidth={3} />}
                  {option === "replace" ? "Remplacer" : "Garder"}
                </button>
              );
            })}
          </span>
        </li>
      ))}
    </ul>
  );
}

type FieldConflict = Array<{ label: string; before: string; after: string }>;
type Run = (key: string, action: () => Promise<{ success: true } | { success: false; error: string }>, done: string) => Promise<void>;

/**
 * Demandes de pièces en cours du dossier : ce qui est attendu, ce qui est arrivé, et la décision de l'équipe.
 * `canArchive` (équipe, et notaire sur ses propres demandes) : en acceptant une pièce, choisir les anciennes
 * pièces à retirer. Sur la fiche (panier présent), « Refaire » met la réponse de côté : elle repart avec le
 * reste, dans un seul e-mail relu avant l'envoi.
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
      {!locked && <BasketBar />}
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
 * anciennes pièces à retirer, refaire). Sert au contrôle guidé de la fiche dossier.
 */
export function ComplementItemReview({
  item,
  target,
  locked = false,
  canArchive = false,
}: {
  item: StaffComplementItem;
  /** Personne à qui la demande est adressée : « Refaire » la met alors dans le panier de la fiche. */
  target?: "OWNER" | "TENANT";
  locked?: boolean;
  canArchive?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const run: Run = async (key, action, done) => {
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
    <ul className="flex flex-col overflow-hidden rounded-lg border bg-card">
      <ItemRow item={item} target={target} locked={locked} busy={busy} run={run} canArchive={canArchive} />
    </ul>
  );
}

const WHO_LABEL = { OWNER: "Propriétaire", TENANT: "Locataire" } as const;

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
  const basket = useComplementBasket();
  const parked = (item: StaffComplementItem) => !!basket?.basket.some((entry) => entry.itemId === item.id);
  const reviewable = request.items.filter((item) => item.status === "PROVIDED" && !parked(item));
  const withOldFiles = canArchive ? reviewable.filter((item) => item.type !== "FIELD" && item.replaceable.length > 0) : [];
  const toReview = reviewable.length;
  const waiting = request.items.filter((item) => item.status === "PENDING").length;
  const target = request.target as "OWNER" | "TENANT";
  const by = request.origin === "NOTAIRE" ? "Demande du notaire" : null;

  const run: Run = async (key, action, done) => {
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
    : // « Envoyée » prêtait à confusion (on aurait dit que le client avait répondu) : c'est notre demande.
      // (Une fois la réponse envoyée, l'en-tête affiche « Réponse reçue le … » à la place.)
      `Demandée le ${fmtDay(request.createdAt)}${request.sentCount > 1 ? ` · relancée ${request.sentCount - 1} fois` : ""} · pas encore de réponse`;
  // Ce qui est reçu d'abord (à contrôler), puis ce qui est attendu, puis ce qui est accepté.
  const ORDER: Record<string, number> = { PROVIDED: 0, PENDING: 1, ACCEPTED: 2 };
  const items = [...request.items].sort((a, b) => (ORDER[a.status] ?? 3) - (ORDER[b.status] ?? 3));
  const state =
    request.status === "ACCEPTED"
      ? { text: "Terminée", tone: "bg-green-100 text-green-800" }
      : toReview > 0
        ? { text: `${toReview} à contrôler`, tone: "bg-blue-100 text-blue-800" }
        : waiting > 0
          ? { text: `${waiting} en attente`, tone: "bg-amber-100 text-amber-900" }
          : { text: "Mise de côté", tone: "bg-red-100 text-red-800" };

  return (
    <>
      <section id={`demande-${request.id}`} className="scroll-mt-64 overflow-hidden rounded-xl border bg-card">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
          {/* Au moins 12rem pour le nom : dans une colonne étroite, ce sont les étiquettes qui passent à la ligne. */}
          <span className="flex min-w-0 flex-1 basis-48 flex-col">
            <span className="flex flex-wrap items-center gap-x-2 text-[15px] font-semibold leading-snug">
              {WHO_LABEL[target]} · {request.recipientName}
            </span>
            <span className="text-[12.5px] text-muted-foreground">
              {[by, request.submittedAt ? `Réponse reçue le ${fmtDay(request.submittedAt)}` : sent].filter(Boolean).join(" · ")}
            </span>
          </span>
          {teamBadge && (
            <StateChip tone="neutral" className="bg-slate-100 text-slate-700">
              Par l&apos;équipe BailNotarie
            </StateChip>
          )}
          <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold", state.tone)}>{state.text}</span>
        </header>

        <ul className="flex flex-col divide-y border-t">
          {items.map((item) => (
            <ItemRow key={item.id} item={item} target={target} locked={locked} busy={busy} run={run} canArchive={canArchive} />
          ))}
        </ul>

        {!locked && request.status !== "ACCEPTED" && (
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-4 py-2.5">
            {confirmCancel ? (
              <span className="flex flex-wrap items-center gap-2 text-[13px]">
                Annuler toute la demande ?
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  className="h-8"
                  disabled={!!busy}
                  onClick={() => run("cancel", () => cancelComplementRequest({ requestId: request.id }), "Demande annulée")}
                >
                  {busy === "cancel" && <Loader2 className="size-3.5 animate-spin" />}
                  Oui, annuler
                </Button>
                <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => setConfirmCancel(false)}>
                  Non
                </Button>
              </span>
            ) : waiting > 0 ? (
              <button type="button" className="text-[13px] font-medium text-muted-foreground hover:text-foreground hover:underline" onClick={() => setConfirmCancel(true)}>
                Annuler la demande
              </button>
            ) : (
              <span />
            )}
            <span className="flex flex-wrap items-center gap-2">
              {waiting > 0 && request.status === "OPEN" && <QuickRemind requestId={request.id} className="h-9" />}
              {toReview > 1 && (
                <Button
                  type="button"
                  className="h-9 gap-1.5"
                  disabled={!!busy}
                  onClick={() =>
                    withOldFiles.length > 0
                      ? (setChoices({}), setAcceptingAll(true))
                      : run(
                          "accept-all",
                          async () => {
                            // Seulement ce qui n'est pas mis de côté pour être refait.
                            const errors: string[] = [];
                            for (const item of reviewable) {
                              const result = await reviewComplementItem({ itemId: item.id, decision: "accept" });
                              if (!result.success) errors.push(`${item.label} : ${result.error}`);
                            }
                            return errors.length > 0 ? { success: false as const, error: errors.join(" ; ") } : { success: true as const };
                          },
                          "Tout est accepté",
                        )
                  }
                >
                  {busy === "accept-all" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                  Tout accepter ({toReview})
                </Button>
              )}
            </span>
          </footer>
        )}
      </section>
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
                      for (const item of reviewable) {
                        const ids = item.replaceable.filter((doc) => choices[doc.id] === "replace").map((doc) => doc.id);
                        const result = await reviewComplementItem({ itemId: item.id, decision: "accept", archiveDocumentIds: withOldFiles.includes(item) ? ids : undefined });
                        if (!result.success) errors.push(`${item.label} : ${result.error}`);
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
  target,
  locked,
  busy,
  run,
  canArchive,
}: {
  item: StaffComplementItem;
  target?: "OWNER" | "TENANT";
  locked: boolean;
  busy: string | null;
  run: Run;
  canArchive: boolean;
}) {
  const field = item.type === "FIELD";
  const reasons = field ? FIELD_REDO_REASONS : REDO_REASONS;
  const basket = useComplementBasket();
  // Sur la fiche : « Refaire » met la réponse dans le panier (une seule demande, e-mail relu avant l'envoi).
  const canPark = !!basket && !!target;
  const parkedEntry = basket?.basket.find((entry) => entry.itemId === item.id) ?? null;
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
  const receivedAt = item.documents.length > 0 ? item.documents[item.documents.length - 1].createdAt : null;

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

  const park = () => {
    if (!basket || !target) return;
    basket.setBasket((current) => [
      ...current.filter((entry) => entry.key !== item.key && entry.itemId !== item.id),
      { key: item.key, target, label: item.label, reason, note: note.trim(), itemId: item.id, type: field ? "FIELD" : "DOCUMENT" },
    ]);
    setRedo(false);
  };
  const unpark = () => basket?.setBasket((current) => current.filter((entry) => entry.itemId !== item.id));

  // Une ligne courte : où en est cette pièce ou cette information.
  const status = parkedEntry
    ? { text: `À refaire · ${REASON_LABELS[parkedEntry.reason].toLowerCase()}`, tone: "font-semibold text-red-700" }
    : item.status === "ACCEPTED"
      ? { text: "Acceptée", tone: "text-green-700" }
      : provided
        ? {
            text: field
              ? "Réponse reçue · à contrôler"
              : `Reçue${receivedAt ? ` le ${fmtDay(receivedAt)}` : ""}${item.sameFile ? " · dans le fichier d'un autre diagnostic" : ""} · à contrôler`,
            tone: "font-semibold text-blue-700",
          }
        : {
            text: `${item.reason === "MISSING" ? "Demandée" : `Redemandée · ${REASON_LABELS[item.reason].toLowerCase()}`}${item.automatic ? " après une de ses réponses" : ""} · en attente`,
            tone: "text-muted-foreground",
          };

  return (
    <li className={cn("flex flex-col gap-2.5 px-4 py-3", parkedEntry && "bg-red-50/50", item.status === "ACCEPTED" && "py-2.5")}>
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cn(
            "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full",
            parkedEntry ? "bg-red-100 text-red-700" : item.status === "ACCEPTED" ? "bg-green-100 text-green-700" : provided ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-500",
          )}
        >
          {parkedEntry ? (
            <RotateCcw className="size-3.5" />
          ) : item.status === "ACCEPTED" ? (
            <Check className="size-3.5" strokeWidth={3} />
          ) : provided ? (
            <Eye className="size-3.5" />
          ) : (
            <Clock3 className="size-3.5" />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cn("text-[14px] font-semibold leading-snug", item.status === "ACCEPTED" && "font-medium text-muted-foreground")}>{item.label}</span>
          <span className={cn("text-[12.5px] leading-snug", status.tone)}>{status.text}</span>
          {(parkedEntry?.note || (!parkedEntry && item.note && item.status !== "ACCEPTED")) && (
            <span className="text-[12.5px] leading-snug text-muted-foreground">« {parkedEntry?.note || item.note} »</span>
          )}
        </span>
        {item.documents.length > 0 && item.status !== "ACCEPTED" && (
          <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
            {item.documents.map((doc, index) => (
              <DocumentViewer
                key={doc.id}
                document={{ id: doc.id, kind: item.kind, fileKey: doc.fileKey, mimeType: doc.mimeType, label: doc.label } as any}
                documentKindLabels={documentKindLabels}
              >
                <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 px-2.5 text-[12.5px]">
                  <Eye className="size-3.5" />
                  {item.documents.length > 1 ? `Fichier ${index + 1}` : "Voir"}
                </Button>
              </DocumentViewer>
            ))}
          </span>
        )}
      </div>

      {field && provided && !parkedEntry && (
        <div className="pl-9">
          {item.changes.length > 0 ? (
            <dl className="grid grid-cols-1 gap-1 rounded-lg border bg-muted/20 px-3 py-2 text-[13px] sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] sm:gap-x-3">
              {item.changes.map((change) => (
                <React.Fragment key={change.label}>
                  <dt className="text-muted-foreground">{change.label}</dt>
                  <dd className="flex min-w-0 flex-wrap items-center gap-x-1.5">
                    <span className="text-muted-foreground line-through decoration-slate-300">{change.before}</span>
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="font-semibold">{change.after}</span>
                  </dd>
                </React.Fragment>
              ))}
            </dl>
          ) : (
            <p className="text-[13px] text-muted-foreground">Le client a confirmé les valeurs, sans rien changer.</p>
          )}
        </div>
      )}

      {conflict && provided && !locked && (
        <div className="ml-9 flex flex-col gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3">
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
          <p className="text-[13px] text-amber-900">Accepter remplacera la valeur actuelle par la réponse du client.</p>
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
        <div className="ml-9 flex flex-col gap-3 rounded-xl border bg-muted/30 p-3.5">
          <div className="flex flex-col gap-0.5">
            <p className="text-[14px] font-semibold">{item.replaceable.length > 1 ? "Que faire des anciens fichiers ?" : "La nouvelle pièce remplace-t-elle l'ancienne ?"}</p>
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
                  className="h-10 gap-1.5 bg-background"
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
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button type="button" variant="ghost" className="h-10" disabled={!!busy} onClick={() => setChoosing(false)}>
                  Annuler
                </Button>
                <Button
                  type="button"
                  className="h-10 gap-1.5"
                  disabled={!!busy || !allChosen(item.replaceable, choice)}
                  onClick={() => accept({ archiveDocumentIds: toReplace(choice) })}
                >
                  {busy === `accept-${item.id}` ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                  {allChosen(item.replaceable, choice) ? "Accepter la nouvelle pièce" : "Choisissez pour chaque fichier"}
                </Button>
              </div>
            </>
          )}
          {item.replaceable.length === 1 && (
            <button type="button" className="w-fit text-[13px] font-medium text-muted-foreground hover:underline" disabled={!!busy} onClick={() => setChoosing(false)}>
              Annuler
            </button>
          )}
        </div>
      )}

      {parkedEntry && !locked && (
        <div className="flex flex-wrap items-center gap-2 pl-9">
          <span className="text-[12.5px] text-red-900/80">Part avec la prochaine demande {target === "TENANT" ? "au locataire" : "au propriétaire"}.</span>
          <button
            type="button"
            className="text-[12.5px] font-semibold text-primary hover:underline"
            onClick={() => {
              setReason(parkedEntry.reason);
              setNote(parkedEntry.note);
              setRedo(true);
            }}
          >
            Changer le motif
          </button>
          <button type="button" className="text-[12.5px] font-semibold text-muted-foreground hover:underline" onClick={unpark}>
            Retirer
          </button>
        </div>
      )}

      {provided && !locked && !redo && !choosing && !conflict && !parkedEntry && (
        <div className="flex flex-wrap gap-2 pl-9">
          <Button type="button" size="sm" className="h-9 gap-1.5" disabled={!!busy} onClick={() => (offersArchive ? setChoosing(true) : accept())}>
            {busy === `accept-${item.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
            Accepter
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5" disabled={!!busy} onClick={() => setRedo(true)}>
            <RotateCcw className="size-3.5" />
            À refaire
          </Button>
        </div>
      )}

      {redo && (
        <div className="ml-9 flex flex-col gap-2.5 rounded-lg border bg-muted/30 p-3">
          <p className="text-[13px] font-semibold">Qu&apos;est-ce qui ne va pas ?</p>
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
          <div className="flex flex-wrap items-center justify-end gap-2">
            {canPark && <span className="mr-auto text-[12px] text-muted-foreground">Rien ne part maintenant : vous relirez l&apos;e-mail avant l&apos;envoi.</span>}
            <Button type="button" size="sm" variant="ghost" className="h-9" disabled={!!busy} onClick={() => setRedo(false)}>
              Annuler
            </Button>
            {canPark ? (
              <Button type="button" size="sm" className="h-9 gap-1.5" onClick={park}>
                <RotateCcw className="size-3.5" />
                {parkedEntry ? "Enregistrer" : "Mettre dans la demande"}
              </Button>
            ) : (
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
            )}
          </div>
        </div>
      )}
    </li>
  );
}
