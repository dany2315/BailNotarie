"use client";

import * as React from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Clock3, Download, File, Hourglass, Inbox, Loader2, Maximize2, Plus, RefreshCw, Send, Undo2, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { stepKeys } from "@/lib/utils/step-keys";
import { DocumentViewer } from "@/components/leases/document-viewer";
import { ACCEPT, useAttachDocument } from "@/components/documents/document-upload-button";
import type { DocumentTarget } from "@/lib/actions/admin-documents";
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
  BIRTH_CERTIFICATE: ["Lisible et complet", "Daté de moins de 3 mois", "Au nom de la personne, avec la même date et le même lieu de naissance"],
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
  diagnosticsStatus,
  audience = "equipe",
  aside,
  eyebrow,
}: {
  /** Parcours du notaire : libellés « Conforme / À redemander », progression, validation de l'équipe rappelée. */
  audience?: "equipe" | "notaire";
  /** Ce qu'on compare avec la pièce (passage de l'acte, données du dossier), à la place des aides et des champs. */
  aside?: React.ReactNode;
  /** Au-dessus du titre, dans le parcours (« Propriétaire », « Le logement »). */
  eyebrow?: string;
  /** Contenu propre à la pièce (lecture des diagnostics, décisions par diagnostic). */
  extra?: React.ReactNode;
  /**
   * Étape Diagnostics du parcours : ce qui part d'office dans la demande de fin (noms), ce qui est déjà demandé
   * (en attente, reçu) et ce que l'équipe doit contrôler. Le bas de la fenêtre dit où on en est.
   */
  diagnosticsStatus?: { asks: Array<{ label: string; question: boolean }>; waiting: number; received: number; toControl: number; formPending: boolean };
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

  // Pièce suivante : on repart du haut du panneau.
  const scrollRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    setFileIndex(0);
    setRedo(false);
    setNote("");
    setReason("ILLEGIBLE");
    setPdfFailed(false);
    scrollRef.current?.scrollTo({ top: 0 });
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
      const result = await setVerificationPoints({ bailId, pointKeys, verified, label: eyebrow ? `${eyebrow} · ${info.label}` : info.label });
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

  // Supprimer : aussi chez le notaire (on ne dépose plus de fichier, on peut encore en retirer un).
  const canDelete = canUpload || (revocable && !actionsLocked);
  const verifiedAll = !!point && point.verified && (row.linkedPoints ?? []).every((linked) => linked.verified);
  const basket = guided?.inBasket ?? null;
  const canAsk = !!complement && !!requestKey;
  const canDecide = !actionsLocked && !!point && state !== "received";
  const who = complement?.target === "TENANT" ? "au locataire" : "au propriétaire";
  const notaire = audience === "notaire";
  const openRedo = () => {
    if (basket && basket.reason !== "MISSING") {
      setReason(basket.reason);
      setNote(basket.note);
    }
    setRedo(true);
  };
  const submitRedo = () => {
    // Redemandée après avoir été validée : la validation tombe.
    if (verifiedAll) setVerified(false);
    if (guided) {
      guided.addToBasket(reason, note.trim());
      setRedo(false);
      onNext?.();
      return;
    }
    setComposing(true);
  };

  /** Décision, toujours visible en bas : la pièce est bonne, ou à redemander (avec son motif). */
  const decision = (() => {
    if (redo && canAsk) {
      return (
        <div className="flex flex-col gap-2.5">
          <div role="radiogroup" aria-label="Motif" className="flex flex-wrap gap-1.5">
            {REDO_REASONS.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={reason === value}
                onClick={() => setReason(value)}
                className={cn(
                  "h-9 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors",
                  reason === value ? "border-red-700 bg-red-700 text-white" : "border-slate-200 bg-white text-foreground hover:border-red-300 hover:text-red-800",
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
            placeholder={`Un mot pour le client (facultatif)`}
            className="h-10 rounded-lg border bg-white px-3 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-red-300"
          />
          <div className="flex items-center gap-2">
            <Button type="button" className="h-11 flex-1 gap-1.5 bg-red-700 text-[14.5px] hover:bg-red-800" onClick={submitRedo}>
              {guided ? (
                basket ? (
                  "Enregistrer"
                ) : (
                  <>
                    Ajouter à la demande
                    <ArrowRight className="size-4" />
                  </>
                )
              ) : (
                <>
                  <Send className="size-4" />
                  Préparer la demande
                </>
              )}
            </Button>
            <Button type="button" variant="ghost" className="h-11" onClick={() => setRedo(false)}>
              Annuler
            </Button>
          </div>
          {basket && (
            <button
              type="button"
              className="flex items-center gap-1.5 self-start text-[13px] font-medium text-muted-foreground hover:text-red-700"
              onClick={() => {
                guided?.removeFromBasket();
                setRedo(false);
              }}
            >
              <Undo2 className="size-3.5" />
              Ne plus la redemander
            </button>
          )}
        </div>
      );
    }
    if (actionsLocked || state === "received") return null;
    if (!doc) {
      if (basket) {
        return (
          <div className="flex h-12 items-center gap-2 rounded-xl bg-red-700 pl-4 pr-1.5 text-[15px] font-semibold text-white">
            <X className="size-4" strokeWidth={3} />À demander {who}
            <button
              type="button"
              aria-label="Ne plus la demander"
              title="Ne plus la demander"
              onClick={() => guided?.removeFromBasket()}
              className="ml-auto flex size-9 items-center justify-center rounded-lg hover:bg-white/15"
            >
              <Undo2 className="size-4" />
            </button>
          </div>
        );
      }
      if (!canAsk || state === "sent") return null;
      return (
        <Button
          type="button"
          className="h-12 w-full gap-2 text-[15px]"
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
          <Send className="size-4" />
          Demander {who}
        </Button>
      );
    }
    if (!canDecide) return null;
    // Diagnostics incomplets : ce qui manque part tout seul dans la demande de fin, ou est déjà demandé. On dit
    // où on en est, sans bouton à cliquer ; « Redemander » ne sert plus qu'à un fichier reçu qui pose problème.
    const diag = diagnosticsStatus;
    if (guided && diag && row.incomplete && !verifiedAll) {
      const { asks } = diag;
      const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;
      // « ERP et plomb (CREP) » ; la réponse sur les installations est nommée à part (« question : … »).
      const joinFr = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} et ${list[list.length - 1]}` : (list[0] ?? ""));
      const diagLabels = asks.filter((ask) => !ask.question).map((ask) => ask.label);
      const names = [
        diagLabels.length > 3 ? `${diagLabels.slice(0, 2).join(", ")} et ${diagLabels.length - 2} autres` : joinFr(diagLabels),
        ...asks.filter((ask) => ask.question).map((ask) => `question « ${ask.label} »`),
      ]
        .filter(Boolean)
        .join(" · ");
      const diagnosticsCount = asks.filter((ask) => !ask.question).length;
      const questionsCount = asks.length - diagnosticsCount;
      const person = complement?.target === "TENANT" ? "le locataire" : "le propriétaire";
      // Ce qui est déjà en cours, en une ligne sous le bandeau principal.
      const already = [
        diag.received ? `${diag.received} reçu${diag.received > 1 ? "s" : ""} à contrôler` : null,
        diag.waiting ? `${diag.waiting} en attente` : null,
      ].filter(Boolean);
      const banner =
        asks.length > 0 ? (
          <StatusBanner
            tone="red"
            icon={<Send className="size-3.5" />}
            // « 2 diagnostics à demander au propriétaire » ; avec sa réponse sur les installations : « … et 1 question pour le propriétaire ».
            title={
              questionsCount
                ? `${[diagnosticsCount ? plural(diagnosticsCount, "diagnostic") : null, plural(questionsCount, "question")].filter(Boolean).join(" et ")} pour ${person}`
                : `${plural(diagnosticsCount, "diagnostic")} à demander ${who}`
            }
            detail={`${names.charAt(0).toUpperCase()}${names.slice(1)} · ${asks.length > 1 ? "partent" : "part"} avec la demande, à la fin`}
            more={already.length ? `Déjà demandés : ${already.join(", ")}` : undefined}
          />
        ) : diag.received > 0 ? (
          <StatusBanner
            tone="blue"
            icon={<Inbox className="size-4" />}
            title={`Réponse ${person === "le locataire" ? "du locataire" : "du propriétaire"} reçue`}
            detail="À contrôler à l'étape « Réponses du client », après les pièces"
            more={diag.waiting ? `Encore en attente : ${diag.waiting}` : undefined}
          />
        ) : diag.formPending ? (
          <StatusBanner
            tone="slate"
            icon={<Hourglass className="size-4" />}
            title={`En attente du formulaire ${person === "le locataire" ? "du locataire" : "du propriétaire"}`}
            detail="Il y dépose les diagnostics manquants : rien à faire ici"
          />
        ) : (
          <StatusBanner tone="amber" icon={<Clock3 className="size-4" />} title={`Déjà demandé ${who}`} detail="En attente de sa réponse : rien à faire ici" />
        );
      return (
        <div className="flex flex-col gap-2">
          {banner}
          {basket ? (
            <div className="flex items-center gap-2 rounded-lg bg-muted/60 py-1 pl-3 pr-1 text-[13px]">
              <X className="size-3.5 shrink-0 text-red-700" strokeWidth={3} />
              <button type="button" className="min-w-0 flex-1 truncate text-left font-medium hover:underline" onClick={openRedo} title="Changer le motif">
                Fichiers reçus aussi redemandés · {REASON_LABELS[basket.reason].toLowerCase()}
              </button>
              <button
                type="button"
                aria-label="Ne plus la redemander"
                title="Ne plus la redemander"
                onClick={() => guided.removeFromBasket()}
                className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-white hover:text-foreground"
              >
                <Undo2 className="size-3.5" />
              </button>
            </div>
          ) : (
            canAsk &&
            state !== "sent" &&
            !diag.formPending && (
              <button type="button" onClick={openRedo} className="self-start rounded-md px-1 text-[12.5px] font-medium text-muted-foreground hover:text-red-700">
                Un fichier reçu pose problème ? <span className="underline underline-offset-2">Le redemander</span>
              </button>
            )
          )}
        </div>
      );
    }
    // Tous les diagnostics exigés sont là, mais l'équipe doit encore en contrôler : on le rappelle avant « Valider ».
    const toControl = diag && !verifiedAll && !basket ? diag.toControl : 0;
    const segment = "flex h-12 min-w-0 items-center justify-center gap-2 rounded-xl border-2 px-3 text-[15px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45";
    return (
      <div className="flex flex-col gap-1.5">
        {toControl > 0 && (
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-amber-800">
            <AlertTriangle className="size-3.5 shrink-0" />
            {toControl} diagnostic{toControl > 1 ? "s" : ""} à contrôler ci-dessus avant de valider
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={verifiedAll}
            disabled={pending || (!verifiedAll && !!row.incomplete)}
            title={row.incomplete && !verifiedAll ? "Incomplète : elle ne peut pas être déclarée bonne" : verifiedAll ? "Annuler la validation" : undefined}
            onClick={() => setVerified(!verifiedAll)}
            className={cn(
              segment,
              "group",
              verifiedAll ? "border-green-700 bg-green-700 text-white hover:border-slate-700 hover:bg-slate-700" : "border-green-200 bg-white text-green-800 hover:border-green-600 hover:bg-green-50",
            )}
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : verifiedAll ? (
              <>
                {/* Survol : la validation s'annule d'un clic. */}
                <span className="flex items-center gap-2 group-hover:hidden">
                  <Check className="size-4" strokeWidth={3} />
                  {notaire ? "Conforme" : "Vérifiée"}
                </span>
                <span className="hidden items-center gap-2 group-hover:flex">
                  <Undo2 className="size-4" />
                  Annuler
                </span>
              </>
            ) : (
              <>
                <Check className="size-4 shrink-0" strokeWidth={3} />
                {notaire ? "Conforme" : "Valider"}
              </>
            )}
          </button>
          <button
            type="button"
            aria-pressed={!!basket}
            disabled={!basket && (!canAsk || state === "sent")}
            title={state === "sent" ? "Déjà réclamée : relancez plutôt" : basket ? "Changer le motif" : undefined}
            onClick={openRedo}
            className={cn(
              segment,
              basket ? "border-red-700 bg-red-700 text-white hover:bg-red-800" : "border-red-200 bg-white text-red-700 hover:border-red-500 hover:bg-red-50",
            )}
          >
            <X className="size-4 shrink-0" strokeWidth={3} />
            {basket ? (
              <span className="flex min-w-0 flex-col items-start leading-tight">
                <span>À redemander</span>
                <span className="truncate text-[12px] font-medium opacity-85">{REASON_LABELS[basket.reason]}</span>
              </span>
            ) : notaire ? (
              "À redemander"
            ) : (
              "Redemander"
            )}
          </button>
        </div>
        {basket?.note && <p className="truncate text-[12.5px] italic text-muted-foreground">« {basket.note} »</p>}
        {!verifiedAll && !basket && (row.linkedPoints ?? []).length > 0 && (
          <p className="text-[12px] text-muted-foreground">Valide aussi : {(row.linkedPoints ?? []).map((linked) => linked.label.toLowerCase()).join(", ")}</p>
        )}
      </div>
    );
  })();

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-hidden p-0 sm:max-w-[min(1100px,100vw)]" onKeyDown={stepKeys({ onPrev, onNext })}>
        {/* Téléphone : une seule colonne qui défile (la pièce, puis ce qu'il faut vérifier), la décision toujours
            en bas. Grand écran : la pièce à gauche, la vérification à droite. */}
        <div className="flex h-full min-h-0 flex-col overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-1 lg:overflow-hidden">
          {/* La pièce en grand */}
          <div className="flex h-[45dvh] min-w-0 shrink-0 flex-col bg-slate-100 lg:h-auto lg:min-h-0">
            <div className="flex min-w-0 items-center gap-1 border-b bg-card py-2 pl-4 pr-12 lg:pr-3">
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold" title={name}>
                {name}
              </span>
              {doc && (
                <>
                  <DocumentViewer document={doc} documentKindLabels={documentKindLabels}>
                    <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label="Agrandir" title="Agrandir">
                      <Maximize2 className="size-4" />
                    </Button>
                  </DocumentViewer>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground"
                    disabled={isFileDownloading(doc.fileKey)}
                    onClick={() => downloadFile(doc.fileKey, name)}
                    aria-label="Télécharger"
                    title="Télécharger"
                  >
                    {isFileDownloading(doc.fileKey) ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                  </Button>
                </>
              )}
            </div>
            <div className="flex min-h-0 flex-1">
              {/* Les fichiers de la pièce, même s'il n'y en a qu'un : remplacer et supprimer sous chacun, ajouter en dessous. */}
              {files.length > 0 && (
                <nav aria-label="Fichiers de la pièce" className="flex w-[88px] shrink-0 flex-col items-center gap-3 overflow-y-auto overflow-x-hidden border-r bg-white/70 px-2 py-3 [scrollbar-width:thin]">
                  {files.map((f, i) => (
                    <div key={f.id} className="flex flex-col items-center gap-1">
                      <button
                        type="button"
                        aria-current={i === fileIndex ? "true" : undefined}
                        aria-label={`Fichier ${i + 1}`}
                        title={`Fichier ${i + 1} · reçu le ${day(f.createdAt)}${f.viaComplement ? " · en réponse à une demande" : ""}`}
                        onClick={() => setFileIndex(i)}
                        className={cn(
                          "relative block h-[84px] w-[66px] overflow-hidden rounded-md bg-white shadow-sm ring-2 transition",
                          i === fileIndex ? "ring-primary" : "ring-transparent opacity-80 hover:opacity-100 hover:ring-slate-300",
                        )}
                      >
                        <PieceThumb doc={f} width={66} className="size-full" />
                        {files.length > 1 && (
                          <span className="absolute bottom-1 left-1 min-w-[18px] rounded bg-slate-900/80 px-1 text-center text-[10.5px] font-bold leading-4 text-white">{i + 1}</span>
                        )}
                      </button>
                      {(canUpload || canDelete) && (
                        <span className="flex items-center">
                          {canUpload && <ReplaceFileIcon key={`replace-${f.id}`} target={row.upload!} kind={row.kind} documentId={f.id} />}
                          {canDelete && <DocumentDeleteButton key={`delete-${f.id}`} documentId={f.id} fileName={`${info.label}${files.length > 1 ? ` · fichier ${i + 1}` : ""}`} iconOnly />}
                        </span>
                      )}
                    </div>
                  ))}
                  {canUpload && <AddFileTile target={row.upload!} kind={row.kind} />}
                </nav>
              )}
              <div className={cn("flex min-h-0 min-w-0 flex-1 justify-center overflow-y-auto p-4", kind === "pdf" && src && !pdfFailed ? "items-start" : "items-center")}>
                {!doc ? (
                  canUpload ? (
                    <AddFileTile target={row.upload!} kind={row.kind} large />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-center text-[14px] text-muted-foreground">
                      <File className="size-10" />
                      Pas encore de fichier
                    </div>
                  )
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
                    Aperçu impossible : téléchargez le fichier.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Ce qu'il faut vérifier, et la décision */}
          <div className="flex flex-col lg:min-h-0">
            {/* En-tête fixe : quelle pièce, de qui */}
            <div className="flex shrink-0 flex-col gap-2 border-b bg-card px-5 pb-4 pt-4 lg:pr-12 lg:pt-5">
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11.5px] font-bold tabular-nums text-white">
                  {index + 1} / {total}
                </span>
                <span className="text-[12px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">{guided ? (eyebrow ?? "Vérification") : "Pièce du dossier"}</span>
              </div>
              {notaire && guided && <StepRail index={index} total={total} />}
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
                {notaire && row.teamCheckedAt && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[12px] font-medium text-slate-700">
                    <Check className="size-3" strokeWidth={3} />
                    Vérifiée par l&apos;équipe le {new Date(row.teamCheckedAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" })}
                  </span>
                )}
              </SheetDescription>
            </div>

            {/* Zone qui défile : ce qu'il faut regarder */}
            <div ref={scrollRef} className="flex flex-col gap-4 px-5 py-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
              {notaire && !doc && !claim && !basket && (
                <p className="rounded-xl border border-dashed px-3.5 py-2.5 text-[13.5px] text-muted-foreground">
                  {canAsk
                    ? "Pas encore fournie. Demandez-la : elle partira avec vos autres demandes, à la fin."
                    : "Pas encore fournie. Le client n'a pas fini son formulaire : elle arrivera avec."}
                </p>
              )}
              {claim?.status === "PROVIDED" && (
                <div className="flex flex-col gap-2">
                  <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[13.5px] text-blue-950">
                    <p className="font-semibold">● Nouvelle pièce envoyée en réponse{claim.submittedAt ? ` le ${day(claim.submittedAt)}` : ""}</p>
                    <p>{claim.origin === "NOTAIRE" ? "Demandée par le notaire : c'est lui qui la contrôle." : "Acceptez-la, ou redemandez-la."}</p>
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

              {/* Lecture des diagnostics affichée : elle dit déjà ce qui manque et ce qu'il faut contrôler. */}
              {row.incomplete && !extra && (
                // Diagnostics incomplets : la pièce ne peut pas être « bonne » tant qu'un diagnostic obligatoire manque.
                <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-[13.5px] text-red-950">
                  <p className="font-semibold text-red-900">Incomplète · {row.incomplete.replace(/^Il manque : /, "il manque ")}</p>
                  <p>Ils partent dans la demande {who}. Un diagnostic non concerné se marque dans la lecture.</p>
                </div>
              )}

              {doc && !extra && !aside && (
                <div className="flex flex-col gap-1.5">
                  <p className="text-[12px] font-bold uppercase tracking-[0.07em] text-muted-foreground">À vérifier</p>
                  <ul className="flex flex-col gap-1.5">
                    {hints.map((hint) => (
                      <li key={hint} className="flex items-start gap-2 text-[14px]">
                        <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary/60" />
                        {hint}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {aside ? (
                aside
              ) : row.compareSpec ? (
                <InlineFields spec={row.compareSpec} locked={revocable ? false : locked || !editable} />
              ) : row.compare ? (
                <div className="text-[14px]">{row.compare}</div>
              ) : null}
              {row.extra && !extra && <div className="flex flex-wrap items-center gap-2 text-[13.5px]">{row.extra}</div>}
              {/* Lecture des diagnostics : même présentation que les données à comparer d'une pièce d'identité. */}
              {extra}
            </div>

            {/* Bas fixe : la décision, puis précédente / suivante */}
            <div className="sticky bottom-0 z-10 flex shrink-0 flex-col gap-3 border-t bg-card px-5 pb-3 pt-4 lg:static">
              {decision}
              <div className="flex items-center justify-between gap-2">
                <Button type="button" variant="ghost" className="h-9 gap-1.5 text-muted-foreground" disabled={!onPrev} onClick={onPrev} aria-keyshortcuts="ArrowLeft" title="Pièce précédente (←)">
                  <ArrowLeft className="size-4" />
                  Précédente
                </Button>
                {onNext ? (
                  <Button type="button" variant="ghost" className="h-9 gap-1.5" onClick={onNext} aria-keyshortcuts="ArrowRight" title="Pièce suivante (→)">
                    Suivante
                    <ArrowRight className="size-4" />
                  </Button>
                ) : (
                  // Dernière pièce du dossier : rien après, on referme plutôt qu'un bouton grisé.
                  <Button type="button" variant="outline" className="h-9 gap-1.5" onClick={onClose}>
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

/** « Remplacer » sous une miniature : le fichier choisi prend la place de celui-ci. */
function ReplaceFileIcon({ target, kind, documentId }: { target: DocumentTarget; kind: string; documentId: string }) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const { onFiles, progress, busy } = useAttachDocument({ target, kind, replaceIds: [documentId] });
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={async (event) => {
          if (event.target.files && event.target.files.length > 0) await onFiles(event.target.files);
          if (inputRef.current) inputRef.current.value = "";
        }}
      />
      <button
        type="button"
        aria-label="Remplacer ce fichier"
        title={busy ? `Envoi… ${progress} %` : "Remplacer"}
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="flex size-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-foreground disabled:opacity-60"
      >
        {busy ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
      </button>
    </>
  );
}

/** « + » : ajouter un ou plusieurs fichiers à la pièce (clic ou glisser-déposer). En grand quand la pièce n'en a aucun. */
function AddFileTile({ target, kind, large = false }: { target: DocumentTarget; kind: string; large?: boolean }) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [over, setOver] = React.useState(false);
  const { onFiles, progress, busy } = useAttachDocument({ target, kind });
  const send = async (list: FileList) => {
    await onFiles(list);
    if (inputRef.current) inputRef.current.value = "";
  };
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
        className="hidden"
        onChange={(event) => event.target.files && event.target.files.length > 0 && send(event.target.files)}
      />
      <button
        type="button"
        aria-label="Ajouter un fichier"
        title="Ajouter un fichier"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          if (event.dataTransfer.files.length > 0) send(event.dataTransfer.files);
        }}
        className={cn(
          "flex shrink-0 flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed font-semibold text-muted-foreground transition-colors hover:border-primary hover:bg-primary/5 hover:text-primary",
          over ? "border-primary bg-primary/5 text-primary" : "border-slate-300",
          large ? "h-full max-h-[420px] min-h-[220px] w-full max-w-[520px] text-[14.5px]" : "h-[84px] w-[66px] text-[11.5px]",
        )}
      >
        {busy ? (
          <>
            <Loader2 className={cn("animate-spin", large ? "size-6" : "size-4")} />
            {progress} %
          </>
        ) : (
          <>
            <Plus className={large ? "size-7" : "size-5"} />
            {large ? "Déposez le fichier ici ou cliquez" : "Ajouter"}
          </>
        )}
      </button>
    </>
  );
}

/** Progression du parcours : un segment par étape, les étapes passées pleines. */
export function StepRail({ index, total }: { index: number; total: number }) {
  return (
    <div className="flex gap-[3px]" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={cn("h-1 flex-1 rounded-full", i < index ? "bg-slate-900" : i === index ? "bg-primary" : "bg-slate-200")} />
      ))}
    </div>
  );
}

/** Bandeau d'état en bas d'une étape : une icône, une phrase, le détail (et ce qui est déjà en cours). */
function StatusBanner({
  tone,
  icon,
  title,
  detail,
  more,
}: {
  tone: "red" | "amber" | "blue" | "slate";
  icon: React.ReactNode;
  title: string;
  detail: string;
  more?: string;
}) {
  const style = {
    red: { box: "border-red-200 bg-red-50", dot: "bg-red-700", title: "text-red-900", text: "text-red-900/75" },
    amber: { box: "border-amber-200 bg-amber-50", dot: "bg-amber-500", title: "text-amber-950", text: "text-amber-950/75" },
    blue: { box: "border-blue-200 bg-blue-50", dot: "bg-blue-600", title: "text-blue-950", text: "text-blue-950/75" },
    slate: { box: "border-slate-200 bg-slate-50", dot: "bg-slate-500", title: "text-slate-900", text: "text-slate-600" },
  }[tone];
  return (
    <div className={cn("flex items-start gap-3 rounded-xl border px-3.5 py-3", style.box)}>
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-white", style.dot)} aria-hidden>
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={cn("text-[14.5px] font-semibold leading-snug", style.title)}>{title}</span>
        <span className={cn("text-[12.5px] leading-snug", style.text)}>{detail}</span>
        {more && <span className={cn("text-[12px] font-medium leading-snug", style.text)}>{more}</span>}
      </span>
    </div>
  );
}
