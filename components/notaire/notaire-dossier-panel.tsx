"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  FileText,
  FileUp,
  Loader2,
  MessageSquare,
  Play,
  ScrollText,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DocumentViewer } from "@/components/leases/document-viewer";
import { ComplementComposer } from "@/components/complements/complement-composer";
import { ComplementRequestsPanel } from "@/components/complements/complement-requests-panel";
import { ComplementBasketProvider } from "@/components/complements/complement-basket";
import { ArchivedDocuments, type ArchivedDocumentRow } from "@/components/admin/archived-documents";
import { BailHistoryList } from "@/components/leases/bail-history-list";
import type { HistoryEvent } from "@/lib/bail/history";
import { NotaireBailChatSheet } from "@/components/notaire/notaire-bail-chat-sheet";
import { NotaireDiagnosticsCard } from "@/components/notaire/notaire-diagnostics";
import { useDownloadFile } from "@/hooks/use-download-file";
import { getBailStatusColor } from "@/lib/utils/bails-labels";
import { documentKindLabels } from "@/lib/utils/document-labels";
import { copyToClipboard } from "@/lib/utils/copy";
import type {
  DossierDocument,
  FactSection,
  NotaireDossierView,
} from "@/lib/notaire/dossier-view";
import type { NotaireReminderSummary, StaffComplementRequest } from "@/lib/actions/complement-requests";
import { NotaireRemindButton } from "@/components/notaire/notaire-remind";
import type { NotaireFormWait } from "@/lib/notaire/form-reminders";
import { cn } from "@/lib/utils";
import { OPEN_PIECE_EVENT, PiecesSection } from "@/components/admin/fiche/pieces-section";
import { NotaireStatusActions } from "@/components/notaire/notaire-status-actions";
import { DossierDownloadMenu } from "@/components/notaire/dossier-download-menu";
import { ActeStep, ComparutionEndSheet, ComparutionProvider } from "@/components/notaire/comparution-review";
import { NotaireLegalList, legalDone } from "@/components/notaire/notaire-legal";
import { START_REVIEW_EVENT, reviewButtonLabel, type GuidedItem } from "@/components/admin/fiche/guided-review";

type Target = "OWNER" | "TENANT";

const dayFr = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Paris",
  });


/** Copie avec un retour visuel bref : la ligne passe en « copié » et un petit toast dit ce qui a été copié. */
function useCopy() {
  const [copied, setCopied] = React.useState<string | null>(null);
  const copy = async (key: string, text: string, label?: string) => {
    const ok = await copyToClipboard(text);
    if (!ok) {
      toast.error("Copie impossible");
      return;
    }
    toast.success(label ? `Copié · ${label}` : "Copié", {
      id: "notaire-copie",
      description: text.length > 120 ? `${text.slice(0, 120)}…` : text,
      duration: 1800,
    });
    setCopied(key);
    window.setTimeout(
      () => setCopied((current) => (current === key ? null : current)),
      1600,
    );
  };
  return { copied, copy };
}

/**
 * Dossier du notaire : en haut ce qu'il fait le plus (tout télécharger, discuter, demander), puis les
 * données à reprendre dans l'acte, chacune copiable d'un clic, et les pièces rangées par personne.
 */
export function NotaireDossierPanel({
  view,
  requests,
  reminders,
  formWaits = [],
  archived = [],
  journal = [],
}: {
  view: NotaireDossierView;
  requests: StaffComplementRequest[];
  /** Relances faites par ce notaire (jamais celles de l'équipe). */
  reminders: Record<Target, NotaireReminderSummary>;
  /** Ce que le dossier attend encore des clients avant d'être prêt (formulaire, locataire à indiquer). */
  formWaits?: NotaireFormWait[];
  /** Anciennes pièces que ce notaire a retirées en acceptant une nouvelle : il peut toujours les rouvrir. */
  archived?: ArchivedDocumentRow[];
  /** Journal du dossier, en lecture seule : données modifiées (par qui, d'où) et pièces. */
  journal?: HistoryEvent[];
}) {
  const [chat, setChat] = React.useState<{
    open: boolean;
    partyId: string | null;
  }>({ open: false, partyId: null });
  const [ask, setAsk] = React.useState<Target | null>(null);
  const { copied, copy } = useCopy();

  const owners = view.parties.filter((p) => p.role === "OWNER");
  const tenants = view.parties.filter((p) => p.role === "TENANT");
  const askable = (target: Target) =>
    view.parties.some((p) => p.role === target && p.askable);
  const toReview = requests.filter((r) => r.status === "SUBMITTED").length;
  // Déjà commencée : une pièce validée par le notaire, ou une demande envoyée par lui.
  const reviewStarted = !!view.review?.started || requests.some((r) => r.origin === "NOTAIRE");
  const reviewToDo = view.bailId && view.review && view.review.groups.length > 0 && ACTIVE.has(view.status) ? view.review.toVerify : 0;

  const partyLine = [
    owners.length > 0 &&
      `${owners.length > 1 ? "Propriétaires" : "Propriétaire"} : ${owners.map((p) => p.name).join(", ")}`,
    tenants.length > 0 &&
      `${tenants.length > 1 ? "Locataires" : "Locataire"} : ${tenants.map((p) => p.name).join(", ")}`,
  ].filter(Boolean);

  return (
    // Panier des demandes du notaire : ce qu'il met de côté (réponse à refaire, pièce manquante), envoyé en une fois.
    <ComplementBasketProvider bailId={view.bailId ?? ""}>
    <ComparutionProvider assignmentId={view.assignmentId}>
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-5 px-4 pb-8 pt-2 sm:px-6 lg:pb-10">
      {/* En-tête */}
      <header className="flex flex-col gap-4 rounded-2xl border bg-background p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            {view.bailLabel && (
              <p className="text-[12.5px] font-medium text-muted-foreground">
                {view.bailLabel}
              </p>
            )}
            <h2 className="mt-1 text-[22px] font-semibold leading-tight tracking-tight sm:text-[24px]">
              {view.address}
            </h2>
            <p className="mt-1.5 text-[13.5px] text-muted-foreground">
              {partyLine.join(" · ")}
            </p>
          </div>
        </div>

        {view.bailId && (
          <NotaireStatusActions
            bailId={view.bailId}
            status={view.status}
            signBlockedReason={view.review?.reason ?? null}
            lead={
              reviewToDo > 0 ? (
                // Le cœur du travail du notaire : tant que des pièces attendent sa vérification, c'est le bouton plein.
                <div className="flex flex-col gap-1">
                  <Button type="button" className="h-10 gap-1.5" onClick={() => window.dispatchEvent(new Event(START_REVIEW_EVENT))}>
                    <Play className="size-4" />
                    {reviewButtonLabel(reviewStarted)}
                  </Button>
                  <p className="text-[12.5px] text-muted-foreground">
                    {reviewToDo} pièce{reviewToDo > 1 ? "s" : ""} à vérifier
                  </p>
                </div>
              ) : undefined
            }
          />
        )}

        {/*
          Une seule action principale au-dessus (la vérification, sinon l'étape suivante) ; ici les outils, en second plan :
          les documents, puis tout ce qui passe par les clients regroupé dans « Clients ».
        */}
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <DossierDownloadMenu assignmentId={view.assignmentId} documentCount={view.documentCount} />
          {view.bailId && (
            // Le Word de la comparution, tout de suite : rien à ouvrir avant.
            <Button asChild variant="outline" className="h-10 gap-2">
              <a href={`/api/notaire/dossiers/${view.assignmentId}/comparution`}>
                <ScrollText className="size-4" />
                Comparution
              </a>
            </Button>
          )}
          {view.bailId && (
            <ClientsMenu
              parties={view.parties}
              askable={askable}
              onChat={(party) => setChat({ open: true, partyId: party.id })}
              onAsk={setAsk}
            />
          )}
          {view.bailId && (
            <NotaireRemindButton
              bailId={view.bailId}
              address={view.address}
              requests={requests}
              reminders={reminders}
              formWaits={formWaits}
              targets={(["OWNER", "TENANT"] as const).filter((target) => view.parties.some((p) => p.role === target))}
            />
          )}
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
        {/* Pièces à vérifier, puis les données */}
        <div className="flex min-w-0 flex-col gap-5">
          {view.bailId && view.review && view.review.groups.length > 0 && (
            <PiecesSection
              groups={view.review.groups}
              bailId={view.bailId}
              diagnostics={view.diagnostics ? <NotaireDiagnosticsCard diagnostics={view.diagnostics} /> : undefined}
              guided={{
                legalChecks: view.legal.length > 0 ? <NotaireLegalList bailId={view.bailId} checks={view.legal} /> : undefined,
                // Toujours montrés au notaire, même ce qui est calculé : il les relit avant l'acte.
                legalPending: view.legal.length,
                answers: [],
                relances: [],
                audience: "notaire",
                pieceAside: (item) => pieceAside(item, view),
                endSheet: (end) => (
                  <ComparutionEndSheet
                    pieces={[end.verified, end.total]}
                    legal={[view.legal.filter(legalDone).length, view.legal.length]}
                    requests={end.requests}
                    index={end.index}
                    steps={end.steps}
                    onClose={end.onClose}
                    onPrev={end.onPrev}
                  />
                ),
                started: reviewStarted,
              }}
            />
          )}
          {view.bail.length > 0 && (
            <FactGroup
              title="Le bail"
              sections={view.bail}
              copied={copied}
              copy={copy}
            />
          )}
          {view.property.length > 0 && (
            <FactGroup
              title="Le bien"
              sections={view.property}
              copied={copied}
              copy={copy}
            />
          )}
          {owners.map((party) => (
            <FactGroup
              key={party.id}
              title={owners.length > 1 ? "Propriétaire" : "Le propriétaire"}
              subtitle={party.kind}
              sections={party.sections}
              copied={copied}
              copy={copy}
            />
          ))}
          {tenants.map((party) => (
            <FactGroup
              key={party.id}
              title={tenants.length > 1 ? "Locataire" : "Le locataire"}
              subtitle={party.kind}
              sections={party.sections}
              copied={copied}
              copy={copy}
            />
          ))}
        </div>

        {/* Pièces */}
        <aside className="flex min-w-0 flex-col gap-5">
          {/* Pièces demandées au client : ce qui est attendu, ce qui est reçu et à vérifier */}
          <section aria-labelledby="demandes-title" className="flex flex-col gap-3">
            <h3 id="demandes-title" className="flex items-center justify-between gap-2 px-1 text-[15px] font-semibold">
              Pièces demandées
              {toReview > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[12px] font-semibold text-amber-900">{toReview} à vérifier</span>
              )}
            </h3>
            {requests.length > 0 ? (
              <ComplementRequestsPanel
                requests={requests}
                canArchive
                teamReadOnly
                sentLabel={(request) => {
                  if (request.origin === "TEAM") return `Demandée par l'équipe le ${dayFr(request.createdAt)}${request.submittedAt ? "" : " · pas encore de réponse"}`;
                  const mine = reminders[request.target as Target];
                  return `Demandée le ${dayFr(request.createdAt)}${mine.count > 0 && mine.lastAt ? `, vous l'avez relancé ${mine.count} fois (dernière le ${dayFr(mine.lastAt)})` : ""}`;
                }}
              />
            ) : (
              <p className="rounded-2xl border border-dashed bg-background px-4 py-4 text-[13px] text-muted-foreground">
                Aucune demande en cours. Pour demander une pièce ou une information, utilisez « Clients » puis « Demander » en haut, ou
                « À redemander » pendant la vérification.
              </p>
            )}
          </section>

          {archived.length > 0 && (
            <ArchivedDocuments documents={archived} subtitle="Remplacées par une nouvelle pièce, toujours consultables" />
          )}

          <OtherPiecesCard view={view} />
          {(view.notes || view.legacyRequests.length > 0) && (
            <section className="rounded-2xl border bg-background p-4">
              {view.notes && (
                <>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                    Note de l&apos;équipe
                  </p>
                  <p className="mt-1.5 whitespace-pre-line text-[13.5px] leading-relaxed">
                    {view.notes}
                  </p>
                </>
              )}
              {view.legacyRequests.length > 0 && (
                <details
                  className={cn("group", view.notes && "mt-4 border-t pt-3")}
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between text-[13px] font-medium text-muted-foreground hover:text-foreground">
                    Anciennes demandes · {view.legacyRequests.length}
                    <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
                  </summary>
                  <ul className="mt-2 flex flex-col gap-2">
                    {view.legacyRequests.map((r) => (
                      <li
                        key={r.id}
                        className="rounded-lg bg-muted/50 px-3 py-2"
                      >
                        <p className="text-[13px] font-medium">{r.title}</p>
                        <p className="text-[12px] text-muted-foreground">
                          {dayFr(r.createdAt)} ·{" "}
                          {r.status === "COMPLETED"
                            ? "Terminée"
                            : r.status === "CANCELLED"
                              ? "Annulée"
                              : "En attente"}
                        </p>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )}
          <details className="group overflow-hidden rounded-2xl border bg-background">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
              <span className="flex min-w-0 flex-col">
                <span className="text-[14.5px] font-semibold">Journal des modifications</span>
                <span className="text-[12.5px] text-muted-foreground">Qui a saisi ou changé chaque donnée, et les pièces</span>
              </span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <div className="border-t px-4 pb-4 pt-3">
              <BailHistoryList events={journal} emptyText="Aucune modification enregistrée depuis la mise en place du journal." />
            </div>
          </details>
          <p className="px-1 text-[12px] text-muted-foreground">
            Dossier confié le {dayFr(view.assignedAt)}
          </p>
        </aside>
      </div>

      {view.bailId && (
        <NotaireBailChatSheet
          bailId={view.bailId}
          dossierId={view.assignmentId}
          bailParties={view.chatParties as any}
          filingSlots={view.review?.slots ?? []}
          onValidatePiece={(slotKey) => {
            // La conversation se ferme : la pièce s'ouvre dans la vérification, prête à être validée.
            // Un instant plus tard : ouverte pendant le clic sur la notification, la fenêtre de la pièce perdait
            // aussitôt le focus et se refermait.
            setChat({ open: false, partyId: null });
            window.setTimeout(() => window.dispatchEvent(new CustomEvent(OPEN_PIECE_EVENT, { detail: slotKey })), 150);
          }}
          selectedPartyId={chat.partyId}
          open={chat.open}
          onOpenChange={(open) =>
            setChat((current) => ({
              open,
              partyId: open ? current.partyId : null,
            }))
          }
          onAsk={(target) => {
            setChat({ open: false, partyId: null });
            if (askable(target)) setAsk(target);
            else
              toast.info(
                "Son formulaire n'est pas encore envoyé : il demande déjà tout ce qui est obligatoire.",
              );
          }}
        />
      )}
      {view.bailId && ask && (
        <ComplementComposer
          bailId={view.bailId}
          target={ask}
          alsoTarget={
            askable(ask === "OWNER" ? "TENANT" : "OWNER")
              ? ask === "OWNER"
                ? "TENANT"
                : "OWNER"
              : undefined
          }
          open
          onOpenChange={(open) => !open && setAsk(null)}
        />
      )}
    </div>
    </ComparutionProvider>
    </ComplementBasketProvider>
  );
}

/** Dossier en cours chez le notaire (ni en préparation, ni signé, ni arrêté). */
const ACTIVE = new Set(["READY_FOR_NOTARY", "CLIENT_CONTACTED", "PROVISION_RECEIVED"]);

const UNION_PIECES = new Set(["CONTRAT_DE_MARIAGE", "CONTRAT_DE_PACS", "LIVRET_DE_FAMILLE"]);

/** Valeur d'une ligne de la fiche (« Le bien », « Mentions du loyer »…), pour la comparer avec une pièce. */
function fact(sections: FactSection[], label: string) {
  for (const section of sections) {
    const row = section.rows.find((r) => r.label === label);
    if (row) return row.value;
  }
  return null;
}

/**
 * Ce que le notaire compare avec chaque pièce : pour l'état civil et la société, le passage de la comparution
 * qu'elle prouve ; pour le titre et les justificatifs du loyer, les données du dossier. Ailleurs, rien de plus.
 */
function pieceAside(item: GuidedItem, view: NotaireDossierView): React.ReactNode | undefined {
  const { row } = item.info;
  const party = view.parties.find((p) => item.group.id === `notaire-${p.id}`);
  // Sans fichier, il n'y a rien à contrôler sur la pièce elle-même : seul le passage de l'acte est montré.
  const has = row.documents.length > 0;
  if (party) {
    if (row.kind === "ID_IDENTITY" && row.compareSpec?.entity === "person") {
      return (
        <ActeStep
          clientId={party.id}
          focus={{ scope: "person", personId: row.compareSpec.id }}
          checks={has ? ["Pièce lisible et en cours de validité"] : undefined}
        />
      );
    }
    if (UNION_PIECES.has(row.kind)) return <ActeStep clientId={party.id} focus={{ scope: "household" }} />;
    if (row.kind === "KBIS" || row.kind === "STATUTES") {
      return <ActeStep clientId={party.id} focus={{ scope: "company" }} checks={!has ? undefined : row.kind === "KBIS" ? ["Extrait de moins de 3 mois"] : ["Statuts signés et à jour"]} />;
    }
    return undefined;
  }
  if (item.group.id === "notaire-logement" && row.kind === "TITLE_DEED") {
    const owners = view.parties.filter((p) => p.role === "OWNER").map((p) => p.name);
    return (
      compareList("À comparer avec le titre", [
          { label: owners.length > 1 ? "Les propriétaires sont les bailleurs" : "Le propriétaire est le bailleur", value: owners.join(" et ") || null },
          { label: "L'adresse du logement", value: view.address },
          {
            label: "Le logement",
            value: [fact(view.property, "Type"), fact(view.property, "Surface"), fact(view.property, "Pièces principales")].filter(Boolean).join(" · ") || null,
          },
          { label: "Les dépendances", value: fact(view.property, "Dépendances") },
          { label: "Le régime de l'immeuble", value: fact(view.property, "Régime juridique") },
        ])
    );
  }
  if (item.group.id === "notaire-bail") {
    const previous = fact(view.bail, "Dernier loyer du locataire précédent");
    if (row.kind === "PREVIOUS_RENT_PROOF" || row.kind === "PREVIOUS_LEASE") {
      return compareList("À comparer avec la pièce", [{ label: "Loyer du locataire précédent", value: previous }]);
    }
    if (row.kind === "PREVIOUS_TENANT_EXIT_PROOF" || row.kind === "LEASE_TERMINATION") {
      return compareList("À comparer avec la pièce", [{ label: "Départ du locataire précédent", value: previous ?? fact(view.bail, "Relocation") }]);
    }
  }
  return undefined;
}

/** Données du dossier à retrouver sur la pièce, une par ligne. */
function compareList(title: string, items: Array<{ label: string; value: string | null }>) {
  const shown = items.filter((item) => item.value);
  if (shown.length === 0) return undefined;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] font-bold uppercase tracking-[0.07em] text-muted-foreground">{title}</p>
      <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-white">
        {shown.map((item) => (
          <li key={item.label} className="flex flex-col gap-0.5 px-3.5 py-2.5">
            <span className="text-[14px] font-semibold">{item.label}</span>
            <span className="text-[13.5px] text-muted-foreground">Dans le dossier : {item.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * « Clients » : tout ce qui passe par le propriétaire ou le locataire, dans un seul menu —
 * discuter avec une personne, ou lui demander une pièce ou une information.
 */
function ClientsMenu({
  parties,
  askable,
  onChat,
  onAsk,
}: {
  parties: NotaireDossierView["parties"];
  askable: (target: Target) => boolean;
  onChat: (party: NotaireDossierView["parties"][number]) => void;
  onAsk: (target: Target) => void;
}) {
  const targets = (["OWNER", "TENANT"] as const).filter((target) => parties.some((p) => p.role === target));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-10 gap-2">
          <MessageSquare className="size-4" />
          Clients
          <ChevronDown className="size-4 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-64">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Discuter avec</DropdownMenuLabel>
        {parties.map((party) => (
          <DropdownMenuItem key={party.id} onSelect={() => onChat(party)} className="gap-2">
            <MessageSquare className="size-4 text-muted-foreground" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{party.name}</span>
              <span className="text-[12px] text-muted-foreground">{party.role === "OWNER" ? "Propriétaire" : "Locataire"}</span>
            </span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Demander une pièce ou une information</DropdownMenuLabel>
        {targets.map((target) => (
          <DropdownMenuItem key={target} disabled={!askable(target)} onSelect={() => onAsk(target)} className="gap-2">
            <FileUp className="size-4 text-muted-foreground" />
            <span className="flex min-w-0 flex-col">
              <span>{target === "OWNER" ? "Au propriétaire" : "Au locataire"}</span>
              {!askable(target) && (
                <span className="text-[12px] text-muted-foreground">Son formulaire n&apos;est pas encore envoyé</span>
              )}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Un groupe de données (« Le bail », « Le propriétaire »…) : une carte par bloc. */
function FactGroup({
  title,
  subtitle,
  sections,
  copied,
  copy,
  children,
}: {
  title: string;
  subtitle?: string;
  sections: FactSection[];
  copied: string | null;
  copy: (key: string, text: string, label?: string) => void;
  children?: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
        {title}
        {subtitle && (
          <span className="ml-2 font-normal normal-case tracking-normal">
            · {subtitle}
          </span>
        )}
      </h3>
      {sections.map((section) => (
        <article
          key={section.key}
          className="overflow-hidden rounded-2xl border bg-background"
        >
          <div className="border-b px-4 py-3 sm:px-5">
            <p className="truncate text-[15px] font-semibold">
              {section.title}
            </p>
            {section.hint && (
              <p className="text-[12px] text-muted-foreground">
                {section.hint}
              </p>
            )}
          </div>
          {section.rows.length === 0 ? (
            <p className="px-5 py-4 text-[13px] text-muted-foreground">
              Non renseigné
            </p>
          ) : (
            <ul className="divide-y">
              {section.rows.map((row, index) => {
                const key = `${section.key}:${index}`;
                const done = copied === key;
                return (
                  <li key={key}>
                  <button
                    type="button"
                    onClick={() => copy(key, row.value, row.label)}
                    title={`Copier : ${row.value}`}
                    aria-label={`Copier ${row.label} : ${row.value}`}
                    className="group relative grid w-full grid-cols-1 gap-0.5 px-4 py-2.5 pr-14 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none sm:grid-cols-[minmax(7rem,9.5rem)_minmax(0,1fr)] sm:items-baseline sm:gap-4 sm:px-5 sm:pr-14"
                  >
                    <span className="text-[12.5px] text-muted-foreground sm:text-[13px]">
                      {row.label}
                    </span>
                    <span className="whitespace-pre-line break-words text-[14px] font-medium">
                      {row.value}
                    </span>
                    {/* Icône toujours visible : chaque ligne se copie seule, d'un clic. */}
                    <span
                      aria-hidden
                      className={cn(
                        "absolute right-3 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md transition-colors sm:right-4",
                        done
                          ? "bg-emerald-50 text-emerald-600"
                          : "text-muted-foreground group-hover:bg-muted group-hover:text-foreground group-focus-visible:bg-muted group-focus-visible:text-foreground",
                      )}
                    >
                      {done ? <Check className="size-4" /> : <Copy className="size-4" />}
                    </span>
                    <span aria-live="polite" className="sr-only">
                      {done ? `${row.label} copié` : ""}
                    </span>
                  </button>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      ))}
      {children}
    </section>
  );
}

/**
 * Pièces hors de « Pièces du dossier » (pièces jointes d'anciennes demandes) : voir ou télécharger chacune.
 * « Tout télécharger » reste en haut de la page.
 */
function OtherPiecesCard({ view }: { view: NotaireDossierView }) {
  const { downloadFile, isFileDownloading } = useDownloadFile();
  const others = view.documents.filter((group) => group.key === "autres");
  if (others.length === 0) return null;
  return (
    <section aria-labelledby="autres-pieces-title" className="overflow-hidden rounded-2xl border bg-background">
      <h3 id="autres-pieces-title" className="border-b px-4 py-3 text-[15px] font-semibold">
        Autres pièces
      </h3>
      <ul className="flex flex-col py-1.5">
        {others.flatMap((group) =>
          group.documents.map((doc) => (
            <PieceRow key={doc.id} doc={doc} downloading={isFileDownloading(doc.fileKey)} onDownload={() => downloadFile(doc.fileKey, doc.zipName)} />
          )),
        )}
      </ul>
    </section>
  );
}

function PieceRow({
  doc,
  downloading,
  onDownload,
}: {
  doc: DossierDocument;
  downloading: boolean;
  onDownload: () => void;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 px-2">
      <DocumentViewer
        document={{ id: doc.id, kind: doc.kindCode, fileKey: doc.fileKey, mimeType: doc.mimeType, label: doc.fileName } as any}
        documentKindLabels={documentKindLabels}
        triggerClassName="flex w-full min-w-0"
      >
        <span className="flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-muted/60" title={`Voir ${doc.kind}`}>
          <FileText className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[13.5px] font-medium">
              {doc.kind}
              {doc.who && <span className="font-normal text-muted-foreground"> · {doc.who}</span>}
            </span>
            <span className="truncate text-[12px] text-muted-foreground">reçue le {dayFr(doc.createdAt)}</span>
          </span>
          <Eye className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </span>
      </DocumentViewer>
      <Button
        variant="ghost"
        size="icon"
        className="size-9 shrink-0"
        onClick={onDownload}
        disabled={downloading}
        aria-label={`Télécharger ${doc.kind}`}
      >
        {downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
      </Button>
    </li>
  );
}
