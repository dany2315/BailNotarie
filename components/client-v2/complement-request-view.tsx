"use client";

import { ERP_URL } from "@/lib/utils/installations";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { AlertCircle, Check, CheckCircle2, ExternalLink, FileText, Files, Loader2, Lock, Paperclip, Send, UploadCloud, X } from "lucide-react";
import { toast } from "sonner";
import { OwnerCanvas, MicroLabel, Pill, IconTile, PrimaryAction, Surface } from "./owner-ui";
import { SubPageBar } from "./owner-tabs";
import { ACCEPT, MAX_SIZE, uploadToStorage } from "@/components/documents/document-upload-button";
import {
  addComplementDocument,
  removeComplementDocument,
  submitComplementRequest,
  type ClientComplementItem,
  type ClientComplementRequest,
} from "@/lib/actions/complement-requests";
import { REASON_LABELS, REASON_SENTENCES, complementCountLabel, decidesDocuments } from "@/lib/utils/complement";
import { ComplementFieldCard } from "./complement-field-card";
import { cn } from "@/lib/utils";

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });

function formatSize(size: number | null) {
  if (!size) return null;
  return size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} Ko` : `${(size / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

/** Page « Demande » de l'espace client : seulement ce que l'équipe a demandé (informations, puis pièces). */
export function ComplementRequestView({ request, space }: { request: ClientComplementRequest; space: "proprietaire" | "locataire" }) {
  const router = useRouter();
  const [submitting, setSubmitting] = React.useState(false);
  const home = `/client/${space}`;
  const title = request.propertyLabel || request.address.split(",")[0] || "Votre dossier";
  const fields = request.items.filter((item) => item.type === "FIELD" && item.question);
  const pieces = request.items.filter((item) => item.type !== "FIELD");
  const hasFieldItems = request.items.some((item) => item.type === "FIELD");
  const fromNotary = request.origin === "NOTAIRE";
  const kicker = fromNotary ? "Demande du notaire" : hasFieldItems ? "Demande de l'équipe" : "Pièces demandées";
  // Plusieurs diagnostics demandés : ils se déposent ensemble, au même endroit. Le diagnostiqueur remet
  // tantôt un seul document qui les contient tous, tantôt un fichier par diagnostic ; le client n'a pas à
  // trier, l'équipe vérifie que chacun y figure.
  const diagnostics = pieces.filter((item) => item.diagnostic);
  const grouped = diagnostics.length > 1;
  const singles = grouped ? pieces.filter((item) => !item.diagnostic) : pieces;
  const groupReady = grouped && diagnostics.some(hasFile);
  const answered = (item: ClientComplementItem) => item.status === "PROVIDED" || item.status === "ACCEPTED";
  // Compté comme le titre (« 4 pièces et 1 information ») : un fichier de diagnostics couvre tout le groupe.
  const total = fields.length + pieces.length;
  const done = fields.filter(answered).length + singles.filter(hasFile).length + (groupReady ? diagnostics.length : 0);
  const left = total - done;
  const open = request.status === "OPEN";
  // Une réponse peut changer les pièces (électricité de plus de 15 ans → diagnostic électricité) : d'abord les
  // réponses, puis les documents. Les documents restent fermés tant qu'une de ces questions attend sa réponse
  // (sauf si le client a déjà déposé un fichier : on ne lui cache rien de ce qu'il a fait).
  const staged = pieces.length > 0 && fields.some((item) => decidesDocuments(item.question?.id));
  const locked = staged && fields.some((item) => decidesDocuments(item.question?.id) && !answered(item)) && !pieces.some(hasFile);
  const addedByAnswers = pieces.filter((item) => item.automatic && !hasFile(item));
  const what = complementCountLabel([...fields.map(() => ({ kind: "FIELD" as const })), ...pieces.map(() => ({ kind: "DOCUMENT" as const }))]);
  const heading = locked
    ? `${fields.length} question${fields.length > 1 ? "s" : ""}, puis vos documents`
    : `${what} ${fields.length > 0 ? "à compléter" : "à nous envoyer"}`;
  // Le dossier sous la forme du formulaire : les informations se remplissent avec les mêmes règles.
  const form = useForm({ defaultValues: request.form?.values ?? {} });

  const submit = async () => {
    setSubmitting(true);
    const result = await submitComplementRequest({ requestId: request.id });
    setSubmitting(false);
    if (!result.success) {
      toast.error("Envoi impossible", { description: result.error });
      return;
    }
    router.refresh();
  };

  return (
    <>
      <SubPageBar backHref={home} trail={[{ label: "Accueil", href: home }, { label: kicker }]} />
      <OwnerCanvas navOffset={false}>
        <div className="mx-auto w-full max-w-2xl px-4 pb-12 pt-2 sm:px-6 sm:pt-4">
          <header className="mb-6 mt-5">
            <MicroLabel>{kicker}</MicroLabel>
            <h1 className="lp-title mt-1.5 text-[24px] font-bold leading-tight text-slate-900 sm:text-[28px]">
              {open ? heading : "Merci, c'est bien reçu"}
            </h1>
            <p className="mt-1.5 truncate text-[13px] text-slate-500">{title === request.address ? request.address : `${title} · ${request.address}`}</p>
          </header>

          {!open ? (
            <Surface tone="raised" className="flex flex-col items-center gap-3 px-6 py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-6 w-6" />
              </span>
              <p className="text-[15px] font-semibold text-slate-900">
                {request.status === "ACCEPTED" ? "Tout a été validé." : "Votre réponse est envoyée."}
              </p>
              <p className="max-w-sm text-[13.5px] leading-relaxed text-slate-500">
                {request.status === "ACCEPTED"
                  ? "Tout est en ordre de notre côté pour cette demande."
                  : `${fromNotary ? "Le notaire vérifie" : "Notre équipe vérifie"} votre réponse${request.submittedAt ? ` (envoi du ${fmtDay(request.submittedAt)})` : ""}. Nous vous écrirons si quelque chose manque encore.`}
              </p>
              <Link href={home} className="mt-2 text-[13px] font-semibold text-[#3563e9] hover:text-[#2451c7]">
                Retour à l&apos;accueil
              </Link>
            </Surface>
          ) : (
            <div className="flex flex-col gap-4">
              {request.message && (
                <Surface tone="accent" className="flex gap-3 px-4 py-4 sm:px-5">
                  <span
                    aria-hidden
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#5b85f7] to-[#3563e9] text-[11px] font-bold text-white"
                  >
                    BN
                  </span>
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-[#3563e9]">Message de l&apos;équipe BailNotarie</p>
                    <p className="mt-1 whitespace-pre-line text-[14px] leading-relaxed text-slate-700">{request.message}</p>
                  </div>
                </Surface>
              )}

              <div className="flex items-center gap-3 px-1">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#5b85f7] to-[#3563e9] transition-[width] duration-500"
                    style={{ width: `${locked ? (fields.filter(answered).length / fields.length) * 50 : total ? (done / total) * 100 : 0}%` }}
                  />
                </div>
                <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-slate-500">
                  {locked ? "Étape 1 sur 2 · vos réponses" : `${done} / ${total} prêt${done > 1 ? "s" : ""}`}
                </span>
              </div>

              {fields.length > 0 && request.form && (
                <section className="flex flex-col gap-3">
                  {staged ? (
                    <SectionTitle>1 · Vos réponses</SectionTitle>
                  ) : (
                    pieces.length > 0 && <SectionTitle>Informations à compléter</SectionTitle>
                  )}
                  <ul className="flex flex-col gap-3">
                    {fields.map((item) => (
                      <ComplementFieldCard key={item.id} item={item} form={form} ctx={request.form!.ctx} disabled={submitting} />
                    ))}
                  </ul>
                </section>
              )}

              {pieces.length > 0 && locked && (
                <section className="flex flex-col gap-3">
                  <SectionTitle>2 · Vos documents</SectionTitle>
                  <Surface tone="plain" className="flex items-start gap-3 px-4 py-4 sm:px-5">
                    <IconTile icon={Lock} tone="slate" />
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-slate-900">Juste après vos réponses</p>
                      <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
                        Répondez d&apos;abord {fields.length > 1 ? "aux questions" : "à la question"} ci-dessus : la liste des documents à nous envoyer
                        s&apos;affiche ici, adaptée à vos réponses.
                      </p>
                    </div>
                  </Surface>
                </section>
              )}

              {pieces.length > 0 && !locked && (
                <section className="flex flex-col gap-3">
                  {fields.length > 0 && <SectionTitle>{staged ? "2 · Vos documents" : "Pièces à envoyer"}</SectionTitle>}
                  {addedByAnswers.length > 0 && (
                    <p className="-mt-1 px-1 text-[13px] leading-relaxed text-slate-600">
                      Suite à vos réponses, nous avons aussi besoin de :{" "}
                      <span className="font-semibold text-slate-800">{addedByAnswers.map((item) => item.label).join(", ")}</span>.
                    </p>
                  )}
                  {grouped && <DiagnosticsCard items={diagnostics} disabled={submitting} />}
                  {singles.length > 0 && (
                    <ul className="flex flex-col gap-3">
                      {singles.map((item) => (
                        <PieceCard key={item.id} item={item} disabled={submitting} />
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {/* Toujours à portée de main : fixée en bas de l'écran (au-dessus de la barre d'onglets sur mobile),
                  pour qu'on ne quitte pas la page en croyant que déposer les fichiers suffit. */}
              {/* bottom-0 suffit : la zone de défilement garde déjà la place de la barre d'onglets (pb-[76px]). */}
              <div className="sticky bottom-0 z-30 -mx-1 mt-1 pb-3">
                <div
                  className={cn(
                    "flex items-center gap-3 rounded-2xl border px-4 py-3 shadow-[0_-6px_24px_-12px_rgba(15,23,42,0.25)] backdrop-blur-xl sm:px-5",
                    left > 0 || locked ? "border-slate-200 bg-white/95" : "border-emerald-200 bg-emerald-50/95",
                  )}
                >
                  <p className={cn("min-w-0 flex-1 text-[13px] leading-snug", left > 0 || locked ? "text-slate-500" : "font-semibold text-emerald-800")}>
                    {locked
                      ? `Répondez d'abord ${fields.length > 1 ? "aux questions" : "à la question"}, puis ajoutez vos documents.`
                      : left > 0
                      ? `Encore ${left} élément${left > 1 ? "s" : ""} avant l'envoi.`
                      : fromNotary
                        ? "Tout est prêt : il ne reste qu'à envoyer au notaire."
                        : "Tout est prêt : il ne reste qu'à envoyer."}
                  </p>
                  <PrimaryAction onClick={submit} disabled={left > 0 || submitting} className="h-11 shrink-0">
                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {fromNotary ? "Envoyer au notaire" : "Envoyer à l'équipe"}
                  </PrimaryAction>
                </div>
              </div>
            </div>
          )}
        </div>
      </OwnerCanvas>
    </>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-2 px-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-500">{children}</h2>;
}

/** Une pièce est prête quand elle a un fichier, à elle ou envoyé avec les autres diagnostics. */
const hasFile = (item: ClientComplementItem) => item.documents.length > 0 || !!item.sameFileAs;

/** Envoi de fichiers pour une ligne (et, pour un fichier commun, pour les autres diagnostics qu'il couvre). */
function useUpload(item: ClientComplementItem | undefined, alsoItemIds: string[] = []) {
  const router = useRouter();
  const [progress, setProgress] = React.useState<number | null>(null);
  const upload = async (files: File[]) => {
    if (!item) return;
    for (const file of files) {
      if (file.size > MAX_SIZE) {
        toast.error(`${file.name} est trop lourd (20 Mo maximum)`);
        continue;
      }
      try {
        setProgress(0);
        const { fileKey } = await uploadToStorage(file, item.target, item.kind, setProgress);
        const result = await addComplementDocument({
          itemId: item.id,
          fileKey,
          fileName: file.name,
          mimeType: file.type || undefined,
          size: file.size,
          ...(alsoItemIds.length > 0 ? { alsoItemIds } : {}),
        });
        if (!result.success) throw new Error(result.error);
      } catch (error: any) {
        toast.error("Fichier non envoyé", { description: error?.message || "Réessayez dans un instant." });
      }
    }
    setProgress(null);
    router.refresh();
  };
  return { progress, upload };
}

/**
 * Plusieurs diagnostics demandés : une seule carte, une seule zone de dépôt. La liste dit ce qu'il nous
 * faut ; le client dépose ce que son diagnostiqueur lui a remis, en un ou plusieurs fichiers, sans avoir à
 * dire lequel contient quoi. Chaque fichier vaut pour tout le groupe ; l'équipe (et la lecture automatique
 * des diagnostics) contrôle que chacun y est, et redemande seulement celui qui manquerait.
 */
function DiagnosticsCard({ items, disabled }: { items: ClientComplementItem[]; disabled: boolean }) {
  const router = useRouter();
  const [removing, setRemoving] = React.useState<string | null>(null);
  const [anchor, ...others] = items;
  const { progress, upload } = useUpload(anchor, others.map((item) => item.id));
  // Tous les fichiers du groupe, quelle que soit la ligne qui les porte, une seule fois chacun.
  const files = Array.from(new Map(items.flatMap((item) => item.documents.map((doc) => [doc.id, doc] as const))).values()).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const added = items.some(hasFile);
  const busy = progress !== null || disabled;

  const remove = async (documentId: string) => {
    setRemoving(documentId);
    const result = await removeComplementDocument({ documentId });
    setRemoving(null);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <Surface tone={added ? "plain" : "raised"} className="overflow-hidden">
      <div className="flex items-start gap-3 px-4 pb-3 pt-4 sm:px-5">
        <IconTile icon={added ? Check : Files} tone={added ? "emerald" : "blue"} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="text-[14.5px] font-semibold leading-snug text-slate-900">Vos diagnostics</h2>
            <Pill tone={added ? "emerald" : "slate"}>{added ? "Ajoutés" : `${items.length} à envoyer`}</Pill>
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
            {added
              ? "Notre équipe vérifie que chacun y figure. Un diagnostic est dans un fichier à part ? Ajoutez-le simplement."
              : "Déposez les fichiers de votre diagnostiqueur : un seul document ou un par diagnostic."}
          </p>
        </div>
      </div>

      {/* Ce qu'il nous faut : une liste à lire, pas une case à remplir par ligne. */}
      <ul className="mx-4 mb-3 divide-y divide-slate-100 rounded-xl border border-slate-200/70 bg-white sm:mx-5">
        {items.map((item) => {
          const problem = item.reason !== "MISSING";
          return (
            <li key={item.id} className="px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", added ? "bg-emerald-500" : problem ? "bg-amber-500" : "bg-slate-300")} />
                <span className="text-[13px] font-medium text-slate-800">{item.label}</span>
                {problem && !added && <Pill tone="amber">{REASON_LABELS[item.reason]}</Pill>}
              </div>
              {!added && (problem || item.note) && (
                <p className="mt-0.5 pl-3.5 text-[12.5px] leading-snug text-slate-500">
                  {problem ? REASON_SENTENCES[item.reason] : null}
                  {item.note ? <span className="text-slate-700"> {item.note}</span> : null}
                </p>
              )}
              {/* État des risques : le propriétaire le fait lui-même, gratuitement, puis le dépose avec les autres. */}
              {!added && item.diagnostic === "erp" && (
                <a
                  href={ERP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-0.5 inline-flex items-center gap-1 pl-3.5 text-[12.5px] font-semibold text-primary underline underline-offset-2"
                >
                  À faire vous-même, gratuitement, sur errial.georisques.gouv.fr
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </li>
          );
        })}
      </ul>

      {files.length > 0 && (
        <ul className="flex flex-col gap-1.5 px-4 pb-1 sm:px-5">
          {files.map((doc, index) => (
            <li key={doc.id} className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2">
              <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-700">{doc.label || `Fichier ${index + 1}`}</span>
              {formatSize(doc.size) && <span className="shrink-0 text-[12px] tabular-nums text-slate-400">{formatSize(doc.size)}</span>}
              <button
                type="button"
                onClick={() => remove(doc.id)}
                disabled={busy || removing === doc.id}
                aria-label={`Retirer ${doc.label || `le fichier ${index + 1}`}`}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white hover:text-slate-700 disabled:opacity-50"
              >
                {removing === doc.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="px-4 pb-4 pt-2 sm:px-5">
        <DropButton
          busy={busy}
          progress={progress}
          onFiles={(files) => void upload(files)}
          quiet={added}
          label={added ? "Ajouter un autre fichier" : "Choisir mes diagnostics"}
        />
      </div>
    </Surface>
  );
}

/** Zone de dépôt (clic ou glisser-déposer). */
function DropButton({
  busy,
  progress,
  onFiles,
  label,
  quiet = false,
  multiple = true,
}: {
  busy: boolean;
  progress: number | null;
  onFiles: (files: File[]) => void;
  label: string;
  quiet?: boolean;
  multiple?: boolean;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const files = Array.from(event.dataTransfer.files ?? []);
          if (files.length && !busy) onFiles(multiple ? files : files.slice(0, 1));
        }}
        className={cn(
          "flex w-full items-center justify-center gap-2 rounded-xl border border-dashed px-4 text-[13px] font-semibold transition-colors",
          quiet ? "h-10 border-slate-200 text-slate-500 hover:border-slate-300 hover:text-slate-700" : "h-14 border-[#4373f5]/35 bg-[#4373f5]/[0.035] text-[#3563e9] hover:bg-[#4373f5]/[0.07]",
          dragging && "border-[#4373f5] bg-[#4373f5]/10",
          "disabled:cursor-wait disabled:opacity-70",
        )}
      >
        {progress !== null ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Envoi… {progress}%
          </>
        ) : (
          <>
            <UploadCloud className="h-4 w-4" />
            {label}
            <span className="hidden font-normal text-slate-400 sm:inline">· PDF ou photo</span>
          </>
        )}
      </button>
    </>
  );
}

function PieceCard({ item, disabled }: { item: ClientComplementItem; disabled: boolean }) {
  const router = useRouter();
  const [removing, setRemoving] = React.useState<string | null>(null);
  const { progress, upload } = useUpload(item);
  const added = item.documents.length > 0;
  const problem = item.reason !== "MISSING";

  const remove = async (documentId: string) => {
    setRemoving(documentId);
    const result = await removeComplementDocument({ documentId });
    setRemoving(null);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    router.refresh();
  };

  const busy = progress !== null || disabled;

  return (
    <li>
      <Surface tone={added ? "plain" : "raised"} className="overflow-hidden">
        <div className="flex items-start gap-3 px-4 pb-3 pt-4 sm:px-5">
          <IconTile icon={added ? Check : problem ? AlertCircle : FileText} tone={added ? "emerald" : problem ? "amber" : "blue"} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="text-[14.5px] font-semibold leading-snug text-slate-900">{item.label}</h2>
              {added ? (
                <Pill tone="emerald">Ajoutée</Pill>
              ) : (
                <Pill tone={problem ? "amber" : "slate"}>{problem ? REASON_LABELS[item.reason] : "À envoyer"}</Pill>
              )}
            </div>
            {/* Une fois le fichier ajouté, l'explication n'a plus lieu d'être : le fichier suffit. */}
            {!added && (
              <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
                {REASON_SENTENCES[item.reason]}
                {item.note ? <span className="text-slate-700"> {item.note}</span> : null}
              </p>
            )}
            {/* État des risques : le propriétaire le fait lui-même, gratuitement, sur le site de l'État. */}
            {!added && item.diagnostic === "erp" && (
              <a
                href={ERP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-semibold text-primary underline underline-offset-2"
              >
                Faire mon état des risques sur errial.georisques.gouv.fr
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>

        {item.documents.length > 0 && (
          <ul className="flex flex-col gap-1.5 px-4 pb-1 sm:px-5">
            {item.documents.map((doc) => (
              <li key={doc.id} className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2">
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-700">
                  {doc.label || `Fichier ${item.documents.indexOf(doc) + 1}`}
                </span>
                {formatSize(doc.size) && <span className="shrink-0 text-[12px] tabular-nums text-slate-400">{formatSize(doc.size)}</span>}
                <button
                  type="button"
                  onClick={() => remove(doc.id)}
                  disabled={busy || removing === doc.id}
                  aria-label={`Retirer le fichier ${item.documents.indexOf(doc) + 1}`}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white hover:text-slate-700 disabled:opacity-50"
                >
                  {removing === doc.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="px-4 pb-4 pt-2 sm:px-5">
          <DropButton
            busy={busy}
            progress={progress}
            onFiles={(files) => void upload(files)}
            quiet={added}
            label={added ? "Ajouter un autre fichier" : "Choisir un fichier"}
          />
        </div>
      </Surface>
    </li>
  );
}
