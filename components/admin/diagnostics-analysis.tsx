"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock3,
  ExternalLink,
  Loader2,
  Minus,
  MoreHorizontal,
  Paperclip,
  RefreshCw,
  Send,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DocumentViewer } from "@/components/leases/document-viewer";
import { DpeEditor } from "@/components/admin/dpe-editor";
import { EnergyClassBadge } from "@/components/admin/dpe-summary";
import { DiagnosticsLegend } from "@/components/documents/diagnostics-legend";
import { assessDpe } from "@/lib/utils/dpe";
import { formatDate } from "@/lib/utils/formatters";
import { DocumentUploadButton, uploadToStorage, ACCEPT } from "@/components/documents/document-upload-button";
import { documentKindLabels } from "@/lib/utils/document-labels";
import { decideDiagnosticItem, requestDiagnosticAnalysis, revokeDiagnosticDecision } from "@/lib/actions/diagnostic-analysis";
import { displayFileName, isToFix, type DiagnosticItemView, type ItemOwner, type ItemStatus } from "@/lib/diagnostics/items";
import type { DiagnosticStateView } from "@/lib/diagnostics/state";
import type { DiagnosticExtraction } from "@/lib/diagnostics/schema";
import { cn } from "@/lib/utils";
import { InstallationsEditor } from "./installations-editor";

/** Service officiel de l'État : l'état des risques est pré-rempli à partir de l'adresse, puis signé par le propriétaire. */
const ERRIAL_URL = "https://errial.georisques.gouv.fr/";

export const STATUS: Record<ItemStatus, { label: string; chip: string; icon: React.ReactNode }> = {
  replace: {
    label: "À remplacer",
    chip: "bg-red-100 text-red-800",
    icon: <X className="size-3.5 text-red-700" strokeWidth={3} aria-hidden />,
  },
  missing: {
    label: "Manquant",
    chip: "bg-red-100 text-red-800",
    icon: <X className="size-3.5 text-red-700" strokeWidth={3} aria-hidden />,
  },
  check: {
    label: "À vérifier",
    chip: "bg-amber-100 text-amber-900",
    icon: <AlertTriangle className="size-3.5 text-amber-700" aria-hidden />,
  },
  valid: {
    label: "Valide",
    chip: "bg-green-100 text-green-800",
    icon: <Check className="size-3.5 text-green-700" strokeWidth={3} aria-hidden />,
  },
  na: {
    label: "Non concerné",
    chip: "bg-muted text-muted-foreground",
    icon: <Minus className="size-3.5 text-muted-foreground" strokeWidth={3} aria-hidden />,
  },
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" });

/** Exemples de motif, pour aider à écrire court. */
const NOTE_HINTS: Record<string, { conforme: string; na: string }> = {
  electricite: { conforme: "Tableau électrique refait en 2025, attestation de l'électricien", na: "Installation refaite en 2015, facture fournie" },
  gaz: { conforme: "Chaudière remplacée en 2024, attestation du chauffagiste", na: "Pas de gaz dans le logement, confirmé par le propriétaire" },
  plomb: { conforme: "Peintures refaites en 2024, facture fournie", na: "Construit en 1955 d'après l'acte de propriété" },
  amiante: { conforme: "DTA reçu par e-mail le 12/11", na: "Permis de construire de 2001 d'après l'acte" },
};

/** Données lues, en clair (repliées par défaut). */
function ExtractedData({ extraction, notFound }: { extraction: DiagnosticExtraction; notFound: string[] }) {
  const { property, dpe, diagnostician } = extraction;
  const rows: Array<[string, string | null]> = [
    ["Adresse", property.address],
    ["Type", property.type ? property.type.toLowerCase() : null],
    ["Surface", property.surfaceM2 != null ? `${String(property.surfaceM2).replace(".", ",")} m²` : null],
    ["Année de construction", property.constructionYear != null ? String(property.constructionYear) : null],
    ["Consommation d'énergie", dpe.energyKwhM2 != null ? `${dpe.energyKwhM2} kWh/m²/an` : null],
    ["Émissions de CO₂", dpe.emissionsKgM2 != null ? `${dpe.emissionsKgM2} kg CO₂/m²/an` : null],
    ["Numéro officiel du DPE", dpe.ademeNumber],
    ["Diagnostiqueur", [diagnostician.name, diagnostician.company].filter(Boolean).join(" · ") || null],
    ["Certification", diagnostician.certification],
  ];
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-md px-1 py-0.5 text-[12.5px] font-medium text-muted-foreground hover:text-foreground">
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
        Ce qui a été lu dans les fichiers
      </summary>
      <dl className="mt-1.5 grid grid-cols-1 gap-x-3 text-[13px] @sm:grid-cols-[150px_minmax(0,1fr)] @sm:gap-y-0.5">
        {rows.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className="mt-1 text-muted-foreground first:mt-0 @sm:mt-0">{label}</dt>
            <dd className={cn("min-w-0 break-words", !value && "text-muted-foreground")}>{value || "non trouvé"}</dd>
          </React.Fragment>
        ))}
      </dl>
      {notFound.length > 0 && <p className="mt-1 text-[12.5px] text-muted-foreground">Non trouvé dans les fichiers : {notFound.join(", ")}.</p>}
    </details>
  );
}

type DialogMode = { item: DiagnosticItemView; kind: "CONFORME" | "NON_CONCERNE" } | null;

/** « Marquer conforme » (avec ou sans justificatif) ou « Non concerné » : motif obligatoire. */
function DecisionDialog({ mode, bailId, propertyId, onClose }: { mode: DialogMode; bailId: string; propertyId: string; onClose: () => void }) {
  const pathname = usePathname();
  const [withProof, setWithProof] = React.useState<"yes" | "no">("no");
  const [file, setFile] = React.useState<File | null>(null);
  const [note, setNote] = React.useState("");
  const [progress, setProgress] = React.useState<number | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (mode) {
      setWithProof("no");
      setFile(null);
      setNote("");
      setProgress(null);
    }
  }, [mode]);

  if (!mode) return null;
  const conforme = mode.kind === "CONFORME";
  const hint = NOTE_HINTS[mode.item.id]?.[conforme ? "conforme" : "na"] || (conforme ? "Ce qui a été vérifié, et comment" : "Pourquoi ce diagnostic n'est pas exigé");
  const needsFile = conforme && withProof === "yes";
  const canSave = note.trim().length >= 3 && (!needsFile || !!file) && !saving;

  const save = async () => {
    setSaving(true);
    try {
      let proof: { fileKey: string; fileName: string; mimeType?: string; size: number } | undefined;
      if (needsFile && file) {
        setProgress(0);
        const { fileKey } = await uploadToStorage(file, { propertyId }, "OTHER", setProgress);
        proof = { fileKey, fileName: file.name, mimeType: file.type || undefined, size: file.size };
      }
      const result = await decideDiagnosticItem({
        bailId,
        item: mode.item.id,
        kind: mode.kind,
        note: note.trim(),
        basis: mode.item.basis,
        proof,
        revalidate: pathname,
      });
      if (!result.success) throw new Error(result.error);
      toast.success(conforme ? `${mode.item.label} : marqué conforme` : `${mode.item.label} : non concerné`);
      onClose();
    } catch (error: any) {
      toast.error(error?.message || "Enregistrement impossible");
    } finally {
      setSaving(false);
      setProgress(null);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {mode.item.label} : {conforme ? "marquer conforme" : "non concerné"}
          </DialogTitle>
          <DialogDescription>
            {mode.item.plain} {conforme ? "Votre décision et son motif seront visibles du notaire." : "Le notaire verra ce motif."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {conforme && (
            <RadioGroup value={withProof} onValueChange={(value) => setWithProof(value as "yes" | "no")} className="gap-2">
              <Label className="flex cursor-pointer items-center gap-2.5 rounded-md border p-2.5 font-normal has-[[data-state=checked]]:border-primary">
                <RadioGroupItem value="yes" />
                Avec un justificatif
              </Label>
              {withProof === "yes" && (
                <Input type="file" accept={ACCEPT} onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="h-auto py-1.5 text-sm" />
              )}
              <Label className="flex cursor-pointer items-center gap-2.5 rounded-md border p-2.5 font-normal has-[[data-state=checked]]:border-primary">
                <RadioGroupItem value="no" />
                Sans justificatif
              </Label>
            </RadioGroup>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="diagnostic-note">Motif</Label>
            <Textarea id="diagnostic-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder={hint} rows={3} maxLength={500} />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button type="button" onClick={save} disabled={!canSave}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {progress !== null ? `${progress} %` : conforme ? "Marquer conforme" : "Non concerné"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Nouveau fichier non lu : date du diagnostic saisie à la main. */
function DateEntry({ item, bailId }: { item: DiagnosticItemView; bailId: string }) {
  const pathname = usePathname();
  const [date, setDate] = React.useState("");
  const [saving, startSaving] = React.useTransition();
  const save = () =>
    startSaving(async () => {
      const result = await decideDiagnosticItem({ bailId, item: item.id, kind: "DATE", date, revalidate: pathname });
      if (result.success) toast.success("Date enregistrée");
      else toast.error(result.error);
    });
  return (
    <span className="inline-flex items-center gap-1.5">
      <Input
        type="date"
        value={date}
        max={new Date().toISOString().slice(0, 10)}
        onChange={(event) => setDate(event.target.value)}
        className="h-9 w-[150px] text-sm"
        aria-label={`Date du nouveau diagnostic ${item.label}`}
      />
      <Button type="button" size="sm" className="h-9" onClick={save} disabled={!date || saving}>
        {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
        Enregistrer
      </Button>
    </span>
  );
}

/** DPE de la fiche du bien (reporté automatiquement depuis la lecture, modifiable à la main). */
export interface FicheDpe {
  dpeClass: string | null;
  gesClass: string | null;
  /** « yyyy-MM-dd » */
  dpeDate: string | null;
  commercial: boolean;
}


/** Pastille de statut d'une ligne : la couleur et l'icône disent tout de suite où en est le diagnostic. */
type Tone = "bad" | "warn" | "ok" | "muted" | "ask";
const TONE: Record<Tone, { dot: string; word: string; icon: React.ReactNode }> = {
  bad: { dot: "bg-red-100 text-red-700", word: "text-red-700", icon: <X className="size-3.5" strokeWidth={3} aria-hidden /> },
  warn: { dot: "bg-amber-100 text-amber-800", word: "text-amber-800", icon: <AlertTriangle className="size-3.5" strokeWidth={2.5} aria-hidden /> },
  ok: { dot: "bg-green-100 text-green-700", word: "text-green-700", icon: <Check className="size-3.5" strokeWidth={3} aria-hidden /> },
  muted: { dot: "bg-muted text-muted-foreground", word: "text-muted-foreground", icon: <Minus className="size-3.5" strokeWidth={3} aria-hidden /> },
  ask: { dot: "bg-slate-100 text-slate-600", word: "text-slate-600", icon: <Clock3 className="size-3.5" strokeWidth={2.5} aria-hidden /> },
};

function ItemRow({
  item,
  bailId,
  propertyId,
  state,
  locked,
  onDecide,
  dpe,
  requested,
  received,
  asking,
}: {
  item: DiagnosticItemView;
  /** Ce qui manque part dans la demande de fin (pas quand le propriétaire remplit encore son formulaire). */
  asking: boolean;
  /** Déjà dans une demande en cours au propriétaire. */
  requested?: boolean;
  /** Demandé, et le client l'a envoyé : à valider dans la demande. */
  received?: boolean;
  bailId: string;
  propertyId: string;
  state: DiagnosticStateView;
  locked: boolean;
  onDecide: (mode: NonNullable<DialogMode>) => void;
  dpe?: FicheDpe;
}) {
  const pathname = usePathname();
  const [busy, startBusy] = React.useTransition();
  const proof = item.decision?.documentId ? state.documents[item.decision.documentId] : null;

  const run = (action: () => Promise<{ success: boolean; error?: string }>, done: string) =>
    startBusy(async () => {
      const result = await action();
      if (result.success) toast.success(done);
      else toast.error(result.error || "Action impossible");
    });

  const button = (action: DiagnosticItemView["actions"][number]) => {
    const compact = "h-8 gap-1 px-2.5 text-[13px]";
    switch (action) {
      case "upload":
        return (
          <DocumentUploadButton
            key="upload"
            target={{ propertyId }}
            kind="DIAGNOSTICS"
            diagnosticItem={item.id}
            bailId={bailId}
            label={item.status === "replace" ? "Remplacer" : "Ajouter"}
            className={compact}
            icon={<Upload className="size-3.5" />}
            successMessage="Fichier ajouté : lecture en cours"
            disabled={item.reading}
          />
        );
      case "conforme":
        return (
          <Button key="conforme" type="button" size="sm" variant="outline" className={compact} onClick={() => onDecide({ item, kind: "CONFORME" })}>
            <Check className="size-3.5" />
            Conforme
          </Button>
        );
      case "na":
        return (
          <Button key="na" type="button" size="sm" variant="outline" className={compact} onClick={() => onDecide({ item, kind: "NON_CONCERNE" })}>
            <Minus className="size-3.5" />
            Non concerné
          </Button>
        );
      case "erp":
        return (
          <Button key="erp" asChild size="sm" variant="outline" className={compact}>
            <a href={ERRIAL_URL} target="_blank" rel="noopener noreferrer" title="Service officiel de l'État : l'état des risques est pré-rempli à partir de l'adresse">
              Refaire l&apos;ERP
              <ExternalLink className="size-3.5" />
            </a>
          </Button>
        );
      case "date":
        return <DateEntry key="date" item={item} bailId={bailId} />;
    }
  };

  // Une action visible (la principale, plus l'ajout de fichier) ; « conforme » et « non concerné » secondaires dans « ⋯ ».
  const [primary, ...others] = locked ? [] : item.actions;
  const visible = primary ? [primary, ...others.filter((action) => action === "upload" || action === "erp")] : [];
  const menu = others.filter((action) => action === "conforme" || action === "na");
  const actions = visible.length > 0 && (
    <span className="flex shrink-0 flex-wrap items-center gap-1">
      {visible.map(button)}
      {menu.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="sm" variant="ghost" className="size-8 p-0" aria-label={`Autres actions pour ${item.label}`}>
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {menu.map((action) => (
              <DropdownMenuItem key={action} onSelect={() => onDecide({ item, kind: action === "conforme" ? "CONFORME" : "NON_CONCERNE" })}>
                {action === "conforme" ? <Check className="size-4" /> : <Minus className="size-4" />}
                {action === "conforme" ? "Marquer conforme" : "Non concerné"}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </span>
  );

  const dpeEditor =
    dpe && !locked && !item.unverified ? <DpeEditor propertyId={propertyId} dpeClass={dpe.dpeClass} gesClass={dpe.gesClass} dpeDate={dpe.dpeDate} link /> : null;
  // Décision de l'équipe ou date saisie : annulable d'un clic, à droite de la ligne.
  const revokeId = item.decision?.id || item.manualDateId;
  const revoke = revokeId && !locked && (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="size-8 p-0 text-muted-foreground hover:text-foreground"
      disabled={busy}
      title={item.decision ? "Annuler la décision" : "Retirer la date saisie"}
      aria-label={item.decision ? `Annuler la décision pour ${item.label}` : `Retirer la date saisie pour ${item.label}`}
      onClick={() => run(() => revokeDiagnosticDecision({ bailId, decisionId: revokeId, revalidate: pathname }), item.decision ? "Décision annulée" : "Date retirée")}
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />}
    </Button>
  );
  // À droite : une seule chose (corriger le DPE, annuler, ou l'action) ; s'il y en a plus, les actions passent dessous.
  const side = dpeEditor ?? revoke ?? null;
  const actionsBelow = !!actions && (!!side || visible.length > 1 || visible.includes("date"));
  // À droite, l'action et « ⋯ » restent sur une ligne.
  const sideActions = !actionsBelow && actions ? <span className="flex shrink-0 items-center [&>span]:flex-nowrap">{actions}</span> : null;

  // Qui doit agir d'abord (manque, à contrôler), puis le statut.
  // Réponse du propriétaire arrivée : un seul statut, « reçu, à contrôler » (plus « manquant »).
  const tone: Tone = received
    ? "warn"
    : item.who === "owner"
      ? isToFix(item.status)
        ? "bad"
        : "ask"
      : item.who === "team"
        ? "warn"
        : item.status === "na"
          ? "muted"
          : "ok";
  const word = received
    ? // Électricité, gaz : c'est la réponse sur les installations qui est arrivée.
      item.who === "owner" && !isToFix(item.status)
      ? "Réponse reçue · à contrôler"
      : "Reçu · à contrôler"
    : item.who === "owner"
      ? item.status === "missing"
        ? "Manquant"
        : isToFix(item.status)
          ? "À remplacer"
          : // Électricité, gaz : exigé ou non selon ce que le propriétaire répondra sur ses installations.
            "Selon sa réponse"
      : item.who === "team"
        ? "À contrôler"
        : STATUS[item.status].label;
  const dpeShown = dpe && (dpe.dpeClass || dpe.dpeDate) && !item.unverified ? dpe : null;
  const dpeCheck = dpeShown ? assessDpe(dpeShown.dpeClass, dpeShown.dpeDate, undefined, { commercial: dpeShown.commercial }) : null;
  // Décision de l'équipe : son motif suffit (« Marqué non concerné par l'équipe » redirait le statut).
  const detail = item.decision
    ? null
    : dpeShown && item.status === "valid"
      ? dpeShown.dpeDate
        ? `Établi le ${formatDate(dpeShown.dpeDate)}${dpeCheck?.validUntil ? `${dpeCheck.expired ? " · expiré le " : " · valable jusqu'au "}${formatDate(dpeCheck.validUntil)}` : ""}`
        : null
      : item.plain;

  return (
    <li className="flex items-start gap-3 px-3.5 py-3">
      <span className={cn("mt-px flex size-[22px] shrink-0 items-center justify-center rounded-full", TONE[tone].dot)} aria-hidden>
        {TONE[tone].icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="break-words text-[14.5px] font-semibold leading-snug">{item.label}</span>
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px]">
              <span className={cn("font-semibold", TONE[tone].word)}>{word}</span>
              {received ? null : requested ? (
                <span className="rounded-full bg-muted px-1.5 py-px text-[11px] font-semibold text-muted-foreground">
                  {/* Électricité, gaz : c'est la question qui est posée, pas encore le diagnostic. */}
                  {item.who === "owner" && !isToFix(item.status) ? "Question posée" : "Déjà demandé"}
                </span>
              ) : (
                // Manquant ou à refaire, pas encore demandé : il part tout seul dans la demande de fin de vérification.
                !locked &&
                asking &&
                item.who === "owner" &&
                isToFix(item.status) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-1.5 py-px text-[11px] font-semibold text-red-800 ring-1 ring-inset ring-red-200">
                    <Send className="size-2.5" aria-hidden />
                    Sera demandé
                  </span>
                )
              )}
            </span>
          </div>
          {side ?? sideActions}
        </div>

        {dpeShown && dpeShown.dpeClass && (
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5">
            <EnergyClassBadge value={dpeShown.dpeClass} label="Énergie" />
            {dpeShown.gesClass && <EnergyClassBadge value={dpeShown.gesClass} label="Climat (GES)" />}
          </span>
        )}
        {detail && <p className="break-words text-[13px] leading-snug text-muted-foreground">{detail}</p>}
        {dpeCheck?.warning && <p className="text-[12.5px] font-semibold leading-snug text-orange-700">{dpeCheck.warning}</p>}
        {item.decision && (
          <p className="break-words text-[13px] leading-snug text-muted-foreground" title={item.finding ? `Constat d'origine : ${item.finding}` : undefined}>
            {item.decision.note ? <span className="text-foreground/80">« {item.decision.note} »</span> : "Décision de l'équipe"}
            {` · ${item.decision.byName || "l'équipe"}, le ${shortDay(item.decision.at)}`}
          </p>
        )}
        {proof && (
          <DocumentViewer document={proof} documentKindLabels={documentKindLabels}>
            <button type="button" className="inline-flex w-fit items-center gap-1 text-[12.5px] font-medium text-primary hover:underline">
              <Paperclip className="size-3" />
              Voir le justificatif
            </button>
          </DocumentViewer>
        )}
        {/* Seulement ce qui a changé à la main (nouveau fichier, date saisie) : le reste est dans les détails lus. */}
        {item.origin
          ?.split("\n")
          .filter((line) => /^(Nouveau fichier|Date saisie)/.test(line))
          .map((line) => (
            <span key={line} className="truncate text-[12px] text-muted-foreground" title={line}>
              {line}
            </span>
          ))}
        {item.reading && (
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-primary">
            <Loader2 className="size-3.5 animate-spin" />
            Lecture du nouveau fichier…
          </span>
        )}
        {item.unreadFile && !item.reading && item.status !== "valid" && (
          <span className="text-[12.5px] font-medium text-amber-800">
            Nouveau fichier{item.unreadFile.label ? ` « ${displayFileName(item.unreadFile.label)} »` : ""} illisible
            {item.actions.includes("date") ? " : saisissez la date du diagnostic." : " : vérifiez-le, puis marquez conforme."}
          </span>
        )}
        {actionsBelow && <div className="pt-1">{actions}</div>}
      </div>
    </li>
  );
}

/** Groupes de lignes, selon qui doit agir. */
const GROUPS: Array<{ who: Exclude<ItemOwner, "done">; title: string; className: string }> = [
  { who: "owner", title: "À demander au propriétaire", className: "text-red-800" },
  { who: "team", title: "À contrôler par vous", className: "text-amber-900" },
];

/**
 * Diagnostics du bien, une ligne par diagnostic : pastille de statut, constat court, et une action.
 * Les fichiers sont lus automatiquement par l'IA dès qu'ils arrivent ; l'équipe ajoute un nouveau fichier,
 * marque conforme ou non concerné (motif gardé, visible du notaire).
 */
export function DiagnosticsPanel({
  bailId,
  propertyId,
  state,
  locked,
  configured,
  dpe,
  requested = [],
  received = [],
  receivedInstallations = null,
  asking = true,
}: {
  bailId: string;
  propertyId: string;
  dpe: FicheDpe;
  state: DiagnosticStateView;
  /** Lignes déjà dans une demande en cours au propriétaire : « déjà demandé », plus « à demander ». */
  requested?: string[];
  /** Parmi elles, celles que le client a envoyées : « reçu, à valider ». */
  received?: string[];
  /** Réponse du propriétaire sur ses installations, reçue et pas encore acceptée (champs du formulaire). */
  receivedInstallations?: Record<string, unknown> | null;
  /** Les diagnostics manquants partent dans la demande de fin (faux : le propriétaire remplit encore son formulaire). */
  asking?: boolean;
  /** Bail signé : plus de modification. */
  locked: boolean;
  /** Clé OpenAI présente sur le serveur. */
  configured: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [starting, startTransition] = React.useTransition();
  const [dialog, setDialog] = React.useState<DialogMode>(null);
  const running = state.reading === "running";
  const readingItem = state.items.some((item) => item.reading);

  // Lecture en cours : la fiche se recharge toutes les 4 secondes jusqu'au résultat.
  React.useEffect(() => {
    if (!running && !readingItem) return;
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [running, readingItem, router]);

  const reread = () =>
    startTransition(async () => {
      const result = await requestDiagnosticAnalysis({ bailId, revalidate: pathname });
      if (!result.success) toast.error(result.error);
      else toast.success("Lecture lancée : le résultat s'affiche ici dans une à deux minutes");
    });

  const noFiles = state.files.length === 0;
  const requestedSet = new Set(requested);
  const receivedSet = new Set(received);
  // D'abord ce qui manque, puis ce qui est à contrôler, puis ce qui est en ordre.
  const ordered = [...GROUPS.flatMap((group) => state.items.filter((item) => item.who === group.who)), ...state.items.filter((item) => item.who === "done")];
  const canReread = !locked && configured && !noFiles;
  const rereadButton = canReread && (
    <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 px-1.5 text-[12.5px]" onClick={reread} disabled={starting || running}>
      <RefreshCw className={cn("size-3.5", (starting || running) && "animate-spin")} />
      Relire les fichiers
    </Button>
  );
  // Message court au-dessus de la liste, seulement quand la lecture n'est pas à jour.
  const notice = noFiles ? (
    <p className="rounded-lg bg-muted/50 px-3 py-2 text-[13px] text-muted-foreground">Aucun fichier : dès qu&apos;un fichier est ajouté, il est lu automatiquement.</p>
  ) : running ? (
    <p className="inline-flex items-center gap-1.5 rounded-lg bg-primary/5 px-3 py-2 text-[13px] font-medium text-primary">
      <Loader2 className="size-3.5 animate-spin" />
      Lecture des fichiers en cours (jusqu&apos;à 2 minutes)
    </p>
  ) : !configured && state.items.length === 0 ? (
    <p className="rounded-lg bg-muted/50 px-3 py-2 text-[13px] text-muted-foreground">Lecture automatique indisponible sur ce serveur.</p>
  ) : state.reading === "failed" || state.reading === "stalled" ? (
    <p className="flex flex-wrap items-center justify-between gap-x-2 rounded-lg bg-red-50 px-3 py-1.5 text-[13px] font-semibold text-red-800">
      {state.reading === "stalled" ? "La lecture ne s'est pas terminée." : state.error || "La lecture a échoué."}
      {rereadButton}
    </p>
  ) : state.filesChanged ? (
    <p className="flex flex-wrap items-center justify-between gap-x-2 rounded-lg bg-amber-50 px-3 py-1.5 text-[13px] font-semibold text-amber-900">
      Les fichiers ont changé depuis la lecture.
      {rereadButton}
    </p>
  ) : state.items.length === 0 ? (
    <p className="flex flex-wrap items-center justify-between gap-x-2 rounded-lg bg-muted/50 px-3 py-1.5 text-[13px] text-muted-foreground">
      Fichiers pas encore lus.
      {rereadButton}
    </p>
  ) : null;

  return (
    <div className="@container flex flex-col gap-2 whitespace-normal">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-bold uppercase tracking-[0.07em] text-muted-foreground">Diagnostic par diagnostic</p>
        <span className="-mr-1.5 flex items-center">
          <DiagnosticsLegend />
          {!notice && canReread && state.reading === "ready" && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="size-7 p-0 text-muted-foreground hover:text-foreground"
              onClick={reread}
              disabled={starting}
              title={`Relire les fichiers${state.lastRead ? ` · lus le ${when(state.lastRead.at)}` : ""}`}
              aria-label="Relire les fichiers"
            >
              <RefreshCw className={cn("size-3.5", starting && "animate-spin")} />
            </Button>
          )}
        </span>
      </div>

      {notice}

      <ol className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card">
        <InstallationsEditor propertyId={propertyId} installations={state.installations} received={receivedInstallations} locked={locked} row={1} />
        {ordered.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            bailId={bailId}
            propertyId={propertyId}
            state={state}
            locked={locked}
            onDecide={setDialog}
            dpe={item.id === "dpe" ? dpe : undefined}
            requested={requestedSet.has(item.id)}
            received={receivedSet.has(item.id)}
            asking={asking}
          />
        ))}
      </ol>

      {state.extraction && state.items.length > 0 && <ExtractedData extraction={state.extraction} notFound={state.notFound} />}

      <DecisionDialog mode={dialog} bailId={bailId} propertyId={propertyId} onClose={() => setDialog(null)} />
    </div>
  );
}
