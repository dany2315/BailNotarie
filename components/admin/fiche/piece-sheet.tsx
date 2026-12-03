"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Clock3, Download, File, Files, Loader2, Maximize2, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { DocumentViewer } from "@/components/leases/document-viewer";
import { DocumentUploadButton } from "@/components/documents/document-upload-button";
import { DocumentDeleteButton } from "@/components/documents/document-delete-button";
import { ComplementComposer } from "@/components/complements/complement-composer";
import { ComplementItemReview } from "@/components/complements/complement-requests-panel";
import { setVerificationPoints } from "@/lib/actions/verification";
import { useDownloadFile } from "@/hooks/use-download-file";
import { useFileProgress } from "@/hooks/use-file-progress";
import { FileLoadProgress } from "@/components/shared/file-load-progress";
import { documentKindLabels } from "@/lib/utils/document-labels";
import { getPdfPreviewUrl } from "@/lib/utils/pdf-preview";
import { COMPLEMENT_NOTE_MAX, REASON_LABELS, REDO_REASONS, type ComplementReasonValue } from "@/lib/utils/complement";
import { cn } from "@/lib/utils";
import { RemindRequestButton } from "./fiche-context";
import dynamic from "next/dynamic";
import { fileKindOf, signedUrl } from "./piece-thumb";

// Lecture des PDF (pdf.js) : seulement dans le navigateur.
const PdfPages = dynamic(() => import("./pdf-first-page").then((m) => m.PdfPages), { ssr: false });
import { PieceStateChip, type PieceInfo } from "./piece-cards";
import { PieceThumb } from "./piece-thumb";
import { InlineFields } from "./inline-fields";

const day = (d?: Date | string | null) =>
  d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) : null;

/** Ce que l'équipe regarde sur la pièce (aide-mémoire, rien n'est enregistré). */
const HINTS: Record<string, string[]> = {
  ID_IDENTITY: ["Lisible : photo nette, document entier", "En cours de validité", "Au nom de la personne, avec les mêmes informations que celles saisies"],
  KBIS: ["Lisible", "Récent (moins de 3 mois)", "Au nom de la société"],
  STATUTES: ["Lisibles et complets", "Signés", "Au nom de la société"],
  DIAGNOSTICS: ["Tous les diagnostics obligatoires sont là", "Chacun est encore valable", "Pour ce logement"],
  TITLE_DEED: ["Lisible et complet", "Au nom du propriétaire", "Pour ce logement"],
  CONTRAT_DE_MARIAGE: ["Lisible et complet", "Au nom des deux époux"],
  CONTRAT_DE_PACS: ["Lisible et complet", "Au nom des deux partenaires"],
  INSURANCE: ["Lisible", "En cours de validité", "Pour ce logement"],
};
const DEFAULT_HINTS = ["Lisible et complet", "Correspond bien à la pièce demandée"];

/**
 * Panneau de vérification d'une pièce : la pièce en grand à gauche ; à droite ce qu'il faut regarder,
 * les données à comparer, puis « La pièce est bonne » (même validation que la fiche) ou « À redemander »
 * (fenêtre « Demander » habituelle, préremplie). Remplacer, ajouter, supprimer : les mêmes actions qu'avant.
 */
export function PieceSheet({
  info,
  index,
  total,
  locked,
  revocable = false,
  editable,
  complement,
  bailId,
  onClose,
  onPrev,
  onNext,
  extra,
  guided,
}: {
  /** Contenu propre à la pièce (lecture des diagnostics, décisions par diagnostic). */
  extra?: React.ReactNode;
  /**
   * Parcours « Commencer la vérification » : « À redemander » met la pièce de côté (demande envoyée à la
   * fin, depuis le récapitulatif) au lieu d'ouvrir la fenêtre « Demander » tout de suite.
   */
  guided?: {
    stepLabel: string;
    inBasket: { reason: ComplementReasonValue; note: string } | null;
    addToBasket: (reason: ComplementReasonValue, note: string) => void;
    removeFromBasket: () => void;
  };
  info: PieceInfo;
  index: number;
  total: number;
  locked: boolean;
  /** Dossier envoyé au notaire : on peut encore retirer (ou remettre) la validation, rien d'autre. */
  revocable?: boolean;
  editable: boolean;
  complement?: { bailId: string; target: "OWNER" | "TENANT" };
  bailId: string | null;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const { row, point, claim, requestKey, state } = info;
  const files = React.useMemo(
    () => [...row.documents].sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime()),
    [row.documents],
  );
  const [fileIndex, setFileIndex] = React.useState(0);
  const doc = files[Math.min(fileIndex, Math.max(0, files.length - 1))];
  // L'adresse est rangée avec la clé du fichier : en passant d'un fichier à l'autre, l'ancienne adresse
  // n'est jamais affichée sous le nom du nouveau (avant, l'ancien fichier restait un instant à l'écran).
  const [signed, setSigned] = React.useState<{ key: string; url: string } | null>(null);
  const url = doc && signed?.key === doc.fileKey ? signed.url : null;
  const [pending, startTransition] = React.useTransition();
  const [redo, setRedo] = React.useState(false);
  const [reason, setReason] = React.useState<ComplementReasonValue>("ILLEGIBLE");
  const [note, setNote] = React.useState("");
  const [composing, setComposing] = React.useState(false);
  const [pdfFailed, setPdfFailed] = React.useState(false);
  const { downloadFile, isFileDownloading } = useDownloadFile();
  const canUpload = editable && !!row.upload && !locked;
  // Dossier chez le notaire : on peut encore valider, redemander et suivre ses demandes (pas d'envoi de fichier ni de saisie).
  const actionsLocked = locked && !revocable;

  React.useEffect(() => {
    setFileIndex(0);
    setRedo(false);
    setNote("");
    setReason("ILLEGIBLE");
    setPdfFailed(false);
  }, [row.key]);

  React.useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    const key = doc.fileKey;
    signedUrl(key).then((value) => !cancelled && setSigned({ key, url: value }));
    return () => {
      cancelled = true;
    };
  }, [doc?.fileKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const setVerified = (verified: boolean) =>
    startTransition(async () => {
      if (!point || !bailId) return;
      if (verified && row.incomplete) {
        toast.error(`${info.label} : ${row.incomplete.toLowerCase()}`);
        return;
      }
      // La pièce et les données qu'elle prouve (identité, société, situation familiale) : un seul geste.
      const pointKeys = [point.pointKey, ...(row.linkedPoints ?? []).map((linked) => linked.key)];
      const result = await setVerificationPoints({ bailId, pointKeys, verified });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      if (verified) {
        // Bonne finalement : elle ne part plus dans la demande de fin de vérification.
        if (guided?.inBasket) guided.removeFromBasket();
        toast.success(`${info.label} : vérifiée`);
        onNext?.();
      }
    });

  const kind = doc ? fileKindOf(doc) : "other";
  // La pièce arrive avec sa progression ; si ce téléchargement échoue, elle s'affiche depuis son adresse, comme avant.
  const file = useFileProgress(doc && url && (kind === "image" || kind === "pdf") ? url : null, doc?.mimeType);
  const src = file.status === "done" ? file.objectUrl : file.status === "error" ? url : null;
  const hints = HINTS[row.kind] ?? DEFAULT_HINTS;
  // Nom de la pièce, jamais le nom du fichier enregistré (« Pièce d'identité · fichier 2 »).
  const name = doc ? `${info.label}${files.length > 1 ? ` · fichier ${fileIndex + 1}` : ""}` : info.label;

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-hidden p-0 sm:max-w-[min(1100px,100vw)]">
        {/* Téléphone : une seule colonne qui défile (la pièce, puis ce qu'il faut vérifier), « Précédente /
            Suivante » toujours en bas. Grand écran : la pièce à gauche, la vérification à droite. */}
        <div className="flex h-full min-h-0 flex-col overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-1 lg:overflow-hidden">
          {/* La pièce en grand */}
          <div className="flex h-[45dvh] min-w-0 shrink-0 flex-col bg-slate-100 lg:h-auto lg:min-h-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2 border-b bg-card py-2.5 pl-4 pr-12 lg:pr-4">
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold" title={name}>
                {name}
              </span>
              {files.length > 1 && (
                <span className="flex items-center gap-1 rounded-lg bg-slate-900 px-1 py-0.5 text-white">
                  <button
                    type="button"
                    aria-label="Fichier précédent"
                    disabled={fileIndex === 0}
                    onClick={() => setFileIndex((i) => Math.max(0, i - 1))}
                    className="flex size-7 items-center justify-center rounded-md hover:bg-white/15 disabled:opacity-40"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <span className="px-1 text-[12.5px] font-semibold tabular-nums">
                    Fichier {fileIndex + 1} sur {files.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Fichier suivant"
                    disabled={fileIndex >= files.length - 1}
                    onClick={() => setFileIndex((i) => Math.min(files.length - 1, i + 1))}
                    className="flex size-7 items-center justify-center rounded-md hover:bg-white/15 disabled:opacity-40"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </span>
              )}
              {doc && (
                <>
                  <DocumentViewer document={doc} documentKindLabels={documentKindLabels}>
                    <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" aria-label="Agrandir">
                      <Maximize2 className="size-3.5" />
                      <span className="hidden sm:inline">Agrandir</span>
                    </Button>
                  </DocumentViewer>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5"
                    disabled={isFileDownloading(doc.fileKey)}
                    onClick={() => downloadFile(doc.fileKey, name)}
                    aria-label="Télécharger"
                  >
                    {isFileDownloading(doc.fileKey) ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                    <span className="hidden sm:inline">Télécharger</span>
                  </Button>
                </>
              )}
            </div>
            <div className="flex min-h-0 flex-1">
            {files.length > 1 && (
              <nav aria-label="Fichiers de la pièce" className="flex w-[92px] shrink-0 flex-col gap-2 overflow-y-auto border-r bg-white/70 p-2">
                {files.map((file, i) => (
                  <button
                    key={file.id}
                    type="button"
                    aria-current={i === fileIndex ? "true" : undefined}
                    onClick={() => setFileIndex(i)}
                    className={cn(
                      "group flex flex-col items-center gap-1 rounded-lg p-1 text-[11.5px] font-semibold transition-colors",
                      i === fileIndex ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    <span className={cn("relative block h-[84px] w-[66px] overflow-hidden rounded-md ring-2", i === fileIndex ? "ring-primary" : "ring-transparent")}>
                      <PieceThumb doc={file} width={66} className="size-full" />
                    </span>
                    Fichier {i + 1}
                  </button>
                ))}
              </nav>
            )}
            <div className={cn("flex min-h-0 min-w-0 flex-1 justify-center overflow-y-auto p-4", kind === "pdf" && src && !pdfFailed ? "items-start" : "items-center")}>
              {!doc ? (
                <div className="flex flex-col items-center gap-2 text-center text-[14px] text-muted-foreground">
                  <File className="size-10" />
                  Pas encore de fichier pour cette pièce.
                </div>
              ) : !url || ((kind === "image" || kind === "pdf") && !src) ? (
                <FileLoadProgress loaded={file.loaded} total={file.total} />
              ) : kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src!} alt={name} className="max-h-full max-w-full rounded-md object-contain shadow-sm" />
              ) : kind === "pdf" && !pdfFailed ? (
                <PdfPages key={src!} url={src!} onFail={() => setPdfFailed(true)} />
              ) : kind === "pdf" ? (
                // Lecture impossible (fichier protégé, réseau) : le lecteur du navigateur prend le relais.
                <iframe src={getPdfPreviewUrl(url)} title={name} className="size-full min-h-[60vh] rounded-md border bg-white lg:min-h-0" />
              ) : (
                <div className="flex flex-col items-center gap-2 text-center text-[14px] text-muted-foreground">
                  <File className="size-10" />
                  Aperçu impossible pour ce type de fichier : téléchargez-le.
                </div>
              )}
            </div>
            </div>
          </div>

          {/* Ce qu'il faut vérifier, et la réponse */}
          <div className="flex flex-col lg:min-h-0">
            {/* En-tête fixe : quelle pièce, de qui */}
            <div className="flex shrink-0 flex-col gap-2 border-b bg-card px-5 pb-4 pt-4 lg:pr-12 lg:pt-5">
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11.5px] font-bold tabular-nums text-white">
                  {index + 1} / {total}
                </span>
                <span className="text-[12px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">
                  {guided ? guided.stepLabel : "Pièce du dossier"}
                </span>
              </div>
              <SheetTitle className="text-[24px] font-bold leading-tight tracking-tight">{info.label}</SheetTitle>
              {info.owner && (
                <p className="flex min-w-0 items-center gap-1.5 text-[14px] font-medium text-foreground/80">
                  <UserRound className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{info.owner}</span>
                </p>
              )}
              <SheetDescription className="flex flex-wrap items-center gap-1.5 text-[13px]">
                <PieceStateChip info={info} />
                {doc?.createdAt ? <span>reçue le {day(doc.createdAt)}</span> : null}
                {files.length > 1 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[12px] font-semibold text-primary">
                    <Files className="size-3.5" />
                    {files.length} fichiers
                  </span>
                )}
              </SheetDescription>
            </div>

            {/* Zone qui défile : de « À vérifier » jusqu'aux actions */}
            <div className="flex flex-col gap-4 px-5 py-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">

            {claim?.status === "PROVIDED" && (
              <div className="flex flex-col gap-2">
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[13.5px] text-blue-950">
                  <p className="font-semibold">● Nouvelle pièce envoyée en réponse{claim.submittedAt ? ` le ${day(claim.submittedAt)}` : ""}</p>
                  <p>{claim.origin === "NOTAIRE" ? "Demandée par le notaire : c'est lui qui la contrôle." : "Regardez-la puis acceptez-la, ou redemandez-la."}</p>
                </div>
                {claim.origin === "TEAM" && <ComplementItemReview item={claim.item} target={claim.target} locked={actionsLocked} canArchive />}
              </div>
            )}
            {claim?.status === "PENDING" && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13.5px] text-amber-950">
                <p className="flex items-center gap-1.5 font-semibold">
                  <Clock3 className="size-4" />
                  {claim.origin === "NOTAIRE" ? "Demandée par le notaire" : row.documents.length > 0 ? "Redemandée" : "Demandée"} le {day(claim.sentAt)}
                </p>
                <p>
                  {REASON_LABELS[claim.reason]} · pas encore de réponse{claim.sentCount > 1 ? ` · relancée ${claim.sentCount - 1} fois` : ""}
                </p>
                {!actionsLocked && claim.origin === "TEAM" && claim.requestStatus === "OPEN" && (
                  <RemindRequestButton requestId={claim.requestId} email={claim.email} className="mt-2 bg-white" />
                )}
              </div>
            )}

            {doc && (
              <div className="flex flex-col gap-1.5">
                <p className="text-[12px] font-bold uppercase tracking-[0.07em] text-muted-foreground">À vérifier</p>
                <ul className="flex flex-col gap-1.5">
                  {hints.map((hint) => (
                    <li key={hint} className="flex items-start gap-2 text-[14px]">
                      <span aria-hidden className="mt-1 size-2 shrink-0 rounded-full bg-primary/60" />
                      {hint}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {row.compareSpec ? (
              <InlineFields spec={row.compareSpec} locked={revocable ? false : locked || !editable} />
            ) : row.compare ? (
              <div className="text-[14px]">{row.compare}</div>
            ) : null}
            {row.extra && <div className="flex flex-wrap items-center gap-2 text-[13.5px]">{row.extra}</div>}
            {/* Lecture des diagnostics : même présentation que les données à comparer d'une pièce d'identité. */}
            {extra}

            {/* Mise de côté : un seul encadré dit ce qui partira, à la place des boutons de réponse. */}
            {guided?.inBasket && !redo && (
              <div className="flex flex-col gap-2.5 rounded-xl border border-red-200 bg-red-50/70 p-3.5">
                <div className="flex flex-col gap-0.5">
                  <p className="flex items-center gap-1.5 text-[14.5px] font-semibold text-red-900">
                    <X className="size-4" strokeWidth={3} />
                    {guided.inBasket.reason === "MISSING" ? "À demander" : "À redemander"} · {REASON_LABELS[guided.inBasket.reason].toLowerCase()}
                  </p>
                  {guided.inBasket.note && <p className="text-[13.5px] text-red-950">« {guided.inBasket.note} »</p>}
                  <p className="text-[12.5px] text-muted-foreground">
                    Part avec la demande {complement?.target === "TENANT" ? "au locataire" : "au propriétaire"}, à la fin de la vérification.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {doc && point && !row.incomplete && (
                    <Button type="button" size="sm" className="h-9 gap-1.5 bg-green-700 hover:bg-green-800" disabled={pending} onClick={() => setVerified(true)}>
                      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" strokeWidth={3} />}
                      Finalement, la pièce est bonne
                    </Button>
                  )}
                  {doc && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-9 bg-white"
                      onClick={() => {
                        setReason(guided.inBasket!.reason);
                        setNote(guided.inBasket!.note);
                        setRedo(true);
                      }}
                    >
                      Changer le motif
                    </Button>
                  )}
                  <Button type="button" size="sm" variant="ghost" className="h-9 text-red-800 hover:bg-red-100 hover:text-red-900" onClick={guided.removeFromBasket}>
                    Retirer de la demande
                  </Button>
                </div>
              </div>
            )}

            {/* La réponse */}
            {!actionsLocked && point && state !== "received" && !guided?.inBasket && (
              <div className="flex flex-col gap-2">
                {(row.linkedPoints ?? []).length > 0 && (
                  <p className="text-[12.5px] text-muted-foreground">
                    « La pièce est bonne » valide aussi : {(row.linkedPoints ?? []).map((linked) => linked.label.toLowerCase()).join(", ")}.
                  </p>
                )}
                {row.incomplete ? (
                  // Diagnostics incomplets : la pièce ne peut pas être « bonne » tant qu'un diagnostic obligatoire manque.
                  <div className="flex flex-col gap-1 rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-3">
                    <p className="text-[14.5px] font-semibold text-red-900">Incomplète · {row.incomplete.replace(/^Il manque : /, "il manque ")}</p>
                    <p className="text-[13px] text-red-950">
                      Impossible de la déclarer bonne tant qu&apos;ils manquent : ils partent dans la demande au propriétaire, à la fin de la vérification.
                      Un diagnostic qui ne concerne pas ce logement se marque « non concerné » dans la lecture.
                    </p>
                  </div>
                ) : point.verified && (row.linkedPoints ?? []).every((linked) => linked.verified) ? (
                  <p className="flex items-center gap-2 text-[14.5px] font-semibold text-green-800">
                    <Check className="size-4" strokeWidth={3} />
                    Vérifiée
                    <button type="button" className="text-[13px] font-medium text-muted-foreground hover:underline" disabled={pending} onClick={() => setVerified(false)}>
                      Annuler
                    </button>
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Button type="button" className="h-12 gap-1.5 bg-green-700 text-[15px] hover:bg-green-800" disabled={pending} onClick={() => setVerified(true)}>
                      {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" strokeWidth={3} />}
                      La pièce est bonne
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-12 gap-1.5 border-2 border-red-200 text-[15px] text-red-700 hover:bg-red-50 hover:text-red-800"
                      disabled={!complement || !requestKey || state === "sent"}
                      title={state === "sent" ? "Déjà réclamée : relancez plutôt" : undefined}
                      onClick={() => setRedo(true)}
                    >
                      <X className="size-4" strokeWidth={3} />
                      À redemander
                    </Button>
                  </div>
                )}
              </div>
            )}

            {redo && complement && requestKey && (
              <div className="flex flex-col gap-2.5 rounded-xl border border-red-200 bg-red-50/60 p-3.5">
                <p className="text-[14px] font-semibold">Qu&apos;est-ce qui ne va pas ?</p>
                <div role="radiogroup" aria-label="Motif" className="flex flex-wrap gap-1.5">
                  {REDO_REASONS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={reason === value}
                      onClick={() => setReason(value)}
                      className={cn(
                        "h-9 rounded-full border px-3.5 text-[13.5px] font-semibold",
                        reason === value ? "border-red-800 bg-red-800 text-white" : "border-red-200 bg-white text-red-900 hover:border-red-400",
                      )}
                    >
                      {REASON_LABELS[value]}
                    </button>
                  ))}
                </div>
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={COMPLEMENT_NOTE_MAX}
                  placeholder="Un mot pour le client (facultatif)"
                  className="h-10 rounded-lg border border-red-200 bg-white px-3 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                />
                <div className="flex flex-wrap gap-2">
                  {guided ? (
                    <Button
                      type="button"
                      className="h-10 flex-1"
                      onClick={() => {
                        guided.addToBasket(reason, note.trim());
                        setRedo(false);
                        onNext?.();
                      }}
                    >
                      {guided.inBasket ? "Enregistrer et continuer" : "Mettre de côté et continuer"}
                    </Button>
                  ) : (
                    <Button type="button" className="h-10 flex-1" onClick={() => setComposing(true)}>
                      Préparer la demande
                    </Button>
                  )}
                  <Button type="button" variant="ghost" className="h-10" onClick={() => setRedo(false)}>
                    Annuler
                  </Button>
                </div>
                <p className="text-[12.5px] text-muted-foreground">
                  {guided ? "La demande part à la fin de la vérification, avec les autres." : "Vous relisez l'e-mail avant l'envoi."}
                </p>
              </div>
            )}
            {/* Pièce manquante : la demander au client (fenêtre « Demander », motif « manquante »), ou l'ajouter soi-même */}
            {row.documents.length === 0 && !actionsLocked && state !== "sent" && !guided?.inBasket && (
              <div className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50/60 p-3.5">
                <p className="text-[14px] font-semibold text-red-900">{row.required ? "Cette pièce manque au dossier." : "Pièce facultative, pas encore fournie."}</p>
                {complement && requestKey ? (
                  <Button
                    type="button"
                    className="h-11 text-[15px]"
                    onClick={() => {
                      if (guided) {
                        guided.addToBasket("MISSING", "");
                        onNext?.();
                        return;
                      }
                      setReason("MISSING");
                      setNote("");
                      setComposing(true);
                    }}
                  >
                    {guided
                      ? `À demander ${complement.target === "OWNER" ? "au propriétaire" : "au locataire"} · à la fin`
                      : `Demander ${complement.target === "OWNER" ? "au propriétaire" : "au locataire"}`}
                  </Button>
                ) : null}
                <p className="text-[12.5px] text-muted-foreground">
                  {complement && requestKey ? "Vous relisez l'e-mail avant l'envoi. " : ""}
                  {canUpload && <>Vous l&apos;avez reçue par un autre moyen ? Ajoutez-la ci-dessous.</>}
                </p>
              </div>
            )}

            {/* Dossier chez le notaire : on ne dépose plus de fichier soi-même, mais on peut encore en supprimer un. */}
            {!canUpload && revocable && doc && (
              <div className="flex flex-wrap gap-2">
                <DocumentDeleteButton key={`delete-${doc.id}`} documentId={doc.id} fileName={name} />
              </div>
            )}

            {/* Corriger soi-même : mêmes actions que la fiche */}
            {canUpload && (
              <div className="flex flex-wrap gap-2">
                {doc ? (
                  <>
                    {/* Une clé par fichier : un fichier supprimé ou remplacé ne laisse pas son état au suivant. */}
                    <DocumentUploadButton key={`replace-${doc.id}`} target={row.upload!} kind={row.kind} replaceIds={[doc.id]} />
                    <DocumentUploadButton target={row.upload!} kind={row.kind} label="Ajouter un fichier" />
                    <DocumentDeleteButton key={`delete-${doc.id}`} documentId={doc.id} fileName={name} />
                  </>
                ) : (
                  <DocumentUploadButton target={row.upload!} kind={row.kind} />
                )}
              </div>
            )}

            </div>

            {/* Bas fixe : les fichiers de la pièce, puis précédente / suivante */}
            <div className="sticky bottom-0 z-10 flex shrink-0 flex-col gap-3 border-t bg-card px-5 py-3 lg:static">
            {files.length > 0 && (
              <div className="hidden flex-col gap-1 text-[12.5px] text-muted-foreground lg:flex">
                <p className="font-semibold text-foreground">Fichiers de la pièce{files.length > 1 ? ` (${files.length})` : ""}</p>
                <div className="flex max-h-[4.5rem] flex-col gap-0.5 overflow-y-auto">
                  {files.map((file, i) => (
                    <button key={file.id} type="button" onClick={() => setFileIndex(i)} className={cn("truncate text-left hover:underline", i === fileIndex && "font-semibold text-foreground")}>
                      {files.length > 1 ? `Fichier ${i + 1} · ` : ""}
                      reçu le {day(file.createdAt)}
                      {file.viaComplement ? " · reçue en réponse à une demande" : ""}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-between gap-2">
              <Button type="button" variant="outline" className="h-10 gap-1.5" disabled={!onPrev} onClick={onPrev}>
                <ArrowLeft className="size-4" />
                Précédente
              </Button>
              {onNext ? (
                <Button type="button" variant="outline" className="h-10 gap-1.5" onClick={onNext}>
                  Suivante
                  <ArrowRight className="size-4" />
                </Button>
              ) : (
                // Dernière pièce du dossier : rien après, on referme plutôt qu'un bouton grisé.
                <Button type="button" className="h-10 gap-1.5" onClick={onClose}>
                  <Check className="size-4" />
                  Terminer
                </Button>
              )}
            </div>
            </div>
          </div>
        </div>
        {composing && complement && requestKey && (
          <ComplementComposer
            bailId={complement.bailId}
            target={complement.target}
            open
            onOpenChange={(open) => !open && setComposing(false)}
            preselect={{ items: [{ key: requestKey, reason, note: note.trim() }] }}
            onSent={() => {
              setComposing(false);
              setRedo(false);
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
