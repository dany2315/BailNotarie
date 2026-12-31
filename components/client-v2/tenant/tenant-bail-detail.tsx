"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  Check,
  FileText,
  Home,
  MessageSquare,
  Minus,
  ScanSearch,
  ShieldCheck,
  Sofa,
  Store,
  UserRound,
} from "lucide-react";

import { formatCurrency, formatDate } from "@/lib/utils/formatters";
import { getDocumentLabel } from "@/lib/utils/document-labels";
import { cn } from "@/lib/utils";
import { FileStack } from "@/components/documents/file-stack";
import { groupDocumentsByKind } from "@/components/client/grouped-document-previews";
import { commercialPaymentText, commercialTermsSummary, commercialVatText } from "@/lib/utils/commercial-terms";
import { BailChatSheet } from "@/components/client/bail-chat-sheet";
import {
  FieldGrid,
  IconTile,
  MicroLabel,
  OwnerCanvas,
  Pill,
  PrimaryAction,
  ReadField,
  Surface,
} from "../owner-ui";
import { SubPageBar } from "../owner-tabs";
import { TenantStepBar } from "./tenant-bail-line";
import { TenantFeesNotice } from "@/components/leases/tenant-fees-notice";
import { TenantReconfirmCard } from "./tenant-reconfirm-card";
import { agreementTerms } from "@/lib/bail/agreement-terms";
import { BAIL_TYPE_LABELS, RECONFIRM_VIEW, STATUS_VIEW, STEP_INDEX, TERMINAL_STATUSES, needsTenantReconfirmation } from "./model";
import { LocalDateTime } from "@/components/shared/local-date-time";
import { ComplementRequestCards } from "../complement-requests";
import type { ClientComplementRequest } from "@/lib/actions/complement-requests";

/* =========================================================================
   La page d'un bail, côté locataire — rendu seul.

   La route garde l'intégralité de la logique : authentification, contrôle
   d'accès, requête, calculs. Elle ne passe ici que des données déjà prêtes.
   Ce découpage permet aussi de juger la page dans la maquette, sans session
   ni base de données.
   ========================================================================= */

export type TenantBailDetailData = {
  id: string;
  status: string;
  bailType: string | null;
  bailFamily: string | null;
  rentAmount: number | null;
  monthlyCharges: number;
  securityDeposit: number;
  effectiveDate: Date | string | null;
  endDate: Date | string | null;
  paymentDay: number | null;
  /** Le propriétaire partage les frais de notaire avec le locataire (habitation). */
  notaryFeesShared?: boolean | null;
  /** Accord du locataire sur les conditions : date de l'accord en cours, ou date à laquelle il a été redemandé. */
  tenantConfirmedTermsAt?: Date | string | null;
  tenantReconfirmationRequestedAt?: Date | string | null;
  /** Conditions du bail commercial (réponses du propriétaire). */
  commercialTerms?: unknown;
  property: {
    label: string | null;
    fullAddress: string | null;
    surfaceM2: { toString(): string } | null;
    type: string | null;
    legalStatus: string | null;
    /** Zone tendue et encadrement : ce sont des droits du locataire. */
    isTightZone: boolean;
    hasRentControl: boolean;
    /** Le mobilier exigé par la loi pour une location meublée. */
    hasLiterie: boolean;
    hasRideaux: boolean;
    hasPlaquesCuisson: boolean;
    hasFour: boolean;
    hasRefrigerateur: boolean;
    hasCongelateur: boolean;
    hasVaisselle: boolean;
    hasUstensilesCuisine: boolean;
    hasTable: boolean;
    hasSieges: boolean;
    hasEtageresRangement: boolean;
    hasLuminaires: boolean;
    hasMaterielEntretien: boolean;
  };
  documents: Array<{
    id: string;
    kind: string;
    label: string | null;
    createdAt: Date | string;
  }>;
};

const PROPERTY_TYPE_LABELS: Record<string, string> = {
  APPARTEMENT: "Appartement",
  MAISON: "Maison",
  BOUTIQUE: "Boutique",
  BUREAU: "Bureau",
  LOCAL_ACTIVITE: "Local d'activité",
  ENTREPOT: "Entrepôt",
  AUTRE_LOCAL: "Autre local",
};

const LEGAL_STATUS_LABELS: Record<string, string> = {
  PLEIN_PROPRIETE: "Pleine propriété",
  CO_PROPRIETE: "Copropriété",
  LOTISSEMENT: "Lotissement",
};

/** L'ameublement que la loi impose pour une location meublée. */
const FURNITURE: Array<{ key: string; label: string }> = [
  { key: "hasLiterie", label: "Literie avec couette ou couverture" },
  { key: "hasRideaux", label: "Volets ou rideaux dans les chambres" },
  { key: "hasPlaquesCuisson", label: "Plaques de cuisson" },
  { key: "hasFour", label: "Four ou four à micro-ondes" },
  { key: "hasRefrigerateur", label: "Réfrigérateur" },
  { key: "hasCongelateur", label: "Congélateur ou compartiment à congélation" },
  { key: "hasVaisselle", label: "Vaisselle en nombre suffisant" },
  { key: "hasUstensilesCuisine", label: "Ustensiles de cuisine" },
  { key: "hasTable", label: "Table" },
  { key: "hasSieges", label: "Sièges" },
  { key: "hasEtageresRangement", label: "Étagères de rangement" },
  { key: "hasLuminaires", label: "Luminaires" },
  { key: "hasMaterielEntretien", label: "Matériel d'entretien ménager" },
];

const FURNISHED_TYPES = ["BAIL_MEUBLE_1_ANS", "BAIL_MEUBLE_9_MOIS"];

export function TenantBailDetail({
  bail,
  bailId,
  proprietaireName,
  hasProprietaire,
  notaire,
  openChat,
  complementRequests = [],
  /** Dans la maquette, la messagerie n'est pas branchée. */
  demoChat = false,
}: {
  /** Demandes de pièces ou d'informations (équipe ou notaire) qui attendent le locataire sur ce bail. */
  complementRequests?: ClientComplementRequest[];
  bail: TenantBailDetailData;
  bailId: string;
  proprietaireName: string | null;
  hasProprietaire: boolean;
  notaire: { name: string | null; email: string } | null;
  openChat: boolean;
  demoChat?: boolean;
}) {
  // ── Mise en forme ──────────────────────────────────────────────────────────
  const view = needsTenantReconfirmation(bail) ? RECONFIRM_VIEW : STATUS_VIEW[bail.status];
  const statusTitle = view?.title ?? bail.status;
  const statusTone = view?.tone ?? "slate";
  const terminal = TERMINAL_STATUSES.includes(bail.status);
  const isCommercial = bail.bailFamily === "COMMERCIAL";
  const terms = bail.commercialTerms as any;
  // Ce qui regarde le locataire : activité, durée, charges, travaux… (pas le loyer, affiché plus haut).
  const commercialRows = isCommercial
    ? commercialTermsSummary(terms, { bailType: bail.bailType, rentAmount: bail.rentAmount }, { forTenant: true, omitRent: true })
    : [];
  const propertyTitle = bail.property.label || bail.property.fullAddress || "Mon bail";
  const proprietaire = hasProprietaire;

  return (
    <>
      {/* ── Retour + fil d'Ariane ──────────────────────────────────────────
          La même barre de sous-page que chez le propriétaire : elle occupe
          l'emplacement du segmenté, qui s'efface sur cette route. */}
      <SubPageBar
        backHref="/client/locataire/baux"
        trail={[
          { label: "Mes baux", href: "/client/locataire/baux" },
          { label: propertyTitle },
        ]}
      />
      <OwnerCanvas navOffset={false}>
        <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-2 sm:px-6 sm:pt-4 lg:pb-14">

        <header className="mb-6 mt-5">
          <MicroLabel>Espace locataire</MicroLabel>
          <div className="mt-2 flex items-start gap-3.5">
            <IconTile icon={isCommercial ? Store : Home} tone="blue" size="lg" />
            <div className="min-w-0 flex-1">
              <h1 className="lp-title truncate text-[24px] font-bold text-slate-900 sm:text-[28px]">
                {propertyTitle}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <Pill tone={statusTone}>{statusTitle}</Pill>
                {/* L'adresse n'est rappelée que si elle n'est pas déjà le titre,
                    c'est-à-dire quand le bien porte un label. */}
                {bail.property.label && bail.property.fullAddress && (
                  <span className="truncate text-[12.5px] text-slate-500">
                    {bail.property.fullAddress}
                  </span>
                )}
              </div>
            </div>
          </div>

          {!terminal && (
            <TenantStepBar
              stepIndex={STEP_INDEX[bail.status] ?? 0}
              signed={bail.status === "SIGNED"}
              className="mt-5 max-w-[360px]"
            />
          )}
          {view?.note && (
            <p className="mt-3 text-[13px] leading-snug text-slate-500">{view.note}</p>
          )}

          {/* La messagerie se propose en haut de page : reléguée en bas, parmi
              les interlocuteurs, un locataire pouvait ne jamais savoir qu'il a
              le droit d'écrire au notaire. */}
          {notaire && (
            <div className="mt-5">
              {demoChat ? (
                <PrimaryAction className="w-full py-3 sm:w-auto" disabled>
                  <MessageSquare className="h-4 w-4" />
                  Contacter le notaire
                </PrimaryAction>
              ) : (
                <BailChatSheet
                  bailId={bailId}
                  defaultOpen={openChat}
                  trigger={
                    <PrimaryAction className="w-full py-3 sm:w-auto">
                      <MessageSquare className="h-4 w-4" />
                      Contacter le notaire
                    </PrimaryAction>
                  }
                />
              )}
            </div>
          )}
        </header>

        <div className="space-y-4">
          {/* ── Ce qu'on attend du locataire sur ce dossier ─────────────── */}
          <ComplementRequestCards requests={complementRequests} space="locataire" />

          {/* ── Accord à renouveler : conditions modifiées depuis la confirmation ── */}
          {!terminal && !demoChat && bail.tenantReconfirmationRequestedAt && !bail.tenantConfirmedTermsAt && (
            <TenantReconfirmCard
              bailId={bailId}
              commercial={isCommercial}
              terms={agreementTerms({
                bailFamily: bail.bailFamily ?? "HABITATION",
                bailType: bail.bailType ?? "",
                rentAmount: bail.rentAmount ?? 0,
                monthlyCharges: bail.monthlyCharges,
                securityDeposit: bail.securityDeposit,
                effectiveDate: bail.effectiveDate,
                endDate: bail.endDate,
                commercialTerms: terms,
              })}
            />
          )}

          {/* ── Le bail ──────────────────────────────────────────────────── */}
          <Surface tone="raised" className="p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2.5">
              <IconTile icon={FileText} tone="blue" size="sm" />
              <MicroLabel>Le bail</MicroLabel>
            </div>
            <FieldGrid>
              <ReadField
                label="Type de bail"
                value={bail.bailType ? BAIL_TYPE_LABELS[bail.bailType] || bail.bailType : null}
              />
              <ReadField label={isCommercial ? "Loyer mensuel HT" : "Loyer mensuel"} value={formatCurrency(bail.rentAmount)} />
              {isCommercial && bail.rentAmount ? (
                <ReadField label="Loyer annuel HT" value={formatCurrency(bail.rentAmount * 12)} />
              ) : null}
              {isCommercial && commercialVatText(terms) && <ReadField label="TVA" value={commercialVatText(terms)} />}
              {bail.monthlyCharges > 0 && (
                <ReadField
                  label={isCommercial ? "Provision mensuelle pour charges" : "Charges mensuelles"}
                  value={formatCurrency(bail.monthlyCharges)}
                />
              )}
              {bail.securityDeposit > 0 && (
                <ReadField label="Dépôt de garantie" value={formatCurrency(bail.securityDeposit)} />
              )}
              <ReadField label="Date de début" value={formatDate(bail.effectiveDate)} />
              {bail.endDate && <ReadField label="Date de fin" value={formatDate(bail.endDate)} />}
              {isCommercial
                ? commercialPaymentText(terms, bail.paymentDay) && (
                    <ReadField label="Paiement du loyer" value={commercialPaymentText(terms, bail.paymentDay)} />
                  )
                : bail.paymentDay && (
                    <ReadField label="Jour de paiement" value={`Le ${bail.paymentDay} de chaque mois`} />
                  )}
            </FieldGrid>
            {!isCommercial && bail.notaryFeesShared && <TenantFeesNotice rentAmount={Number(bail.rentAmount) || 0} className="mt-4" />}
          </Surface>

          {/* ── Conditions du bail commercial ───────────────────────────── */}
          {commercialRows.length > 0 && (
            <Surface tone="raised" className="p-4 sm:p-5">
              <div className="mb-4 flex items-center gap-2.5">
                <IconTile icon={Store} tone="blue" size="sm" />
                <MicroLabel>Conditions du bail commercial</MicroLabel>
              </div>
              <FieldGrid>
                {commercialRows.map(([label, value]) => (
                  <ReadField key={label} label={label} value={value} wide />
                ))}
              </FieldGrid>
            </Surface>
          )}

          {/* ── Le bien ──────────────────────────────────────────────────── */}
          <Surface tone="raised" className="p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2.5">
              <IconTile icon={Building2} tone="blue" size="sm" />
              <MicroLabel>Le bien</MicroLabel>
            </div>
            <FieldGrid>
              <ReadField label="Adresse" value={bail.property.fullAddress} wide />
              {bail.property.label && <ReadField label="Label" value={bail.property.label} />}
              {bail.property.type && (
                <ReadField
                  label={isCommercial ? "Type de local" : "Type de logement"}
                  value={PROPERTY_TYPE_LABELS[bail.property.type] ?? bail.property.type}
                />
              )}
              {bail.property.surfaceM2 && (
                <ReadField label="Surface" value={`${bail.property.surfaceM2.toString()} m²`} />
              )}
              {bail.property.legalStatus && (
                <ReadField
                  label="Statut du bien"
                  value={LEGAL_STATUS_LABELS[bail.property.legalStatus] ?? bail.property.legalStatus}
                />
              )}
            </FieldGrid>

            {/* Deux mentions qui ne relèvent pas de la description du logement
                mais des droits du locataire : autant qu'il les lise ici. */}
            {/* Droits du bail d'habitation : sans objet pour un bail commercial. */}
            {!isCommercial && (bail.property.isTightZone || bail.property.hasRentControl) && (
              <div className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                {bail.property.isTightZone && (
                  <p className="flex gap-2 text-[12.5px] leading-snug text-slate-500">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#3563e9]" />
                    <span>
                      <span className="font-semibold text-slate-700">Zone tendue.</span> Le préavis
                      de départ y est réduit à un mois.
                    </span>
                  </p>
                )}
                {bail.property.hasRentControl && (
                  <p className="flex gap-2 text-[12.5px] leading-snug text-slate-500">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#3563e9]" />
                    <span>
                      <span className="font-semibold text-slate-700">Loyer encadré.</span> Le loyer
                      de ce logement est plafonné par arrêté préfectoral.
                    </span>
                  </p>
                )}
              </div>
            )}
          </Surface>

          {/* ── Le mobilier, pour une location meublée ───────────────────── */}
          {bail.bailType && FURNISHED_TYPES.includes(bail.bailType) && (
            <Surface tone="raised" className="p-4 sm:p-5">
              <div className="mb-1 flex items-center gap-2.5">
                <IconTile icon={Sofa} tone="blue" size="sm" />
                <MicroLabel>Le mobilier fourni</MicroLabel>
              </div>
              <p className="mb-4 text-[12.5px] leading-snug text-slate-500">
                La loi fixe la liste du mobilier qu'un logement meublé doit comporter. Voici ce que
                le propriétaire a déclaré pour ce logement.
              </p>
              <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {FURNITURE.map((item) => {
                  const present = Boolean(
                    (bail.property as unknown as Record<string, boolean>)[item.key],
                  );
                  return (
                    <li
                      key={item.key}
                      className="flex items-start gap-2 text-[12.5px] leading-snug"
                    >
                      {present ? (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      ) : (
                        <Minus className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300" />
                      )}
                      <span className={present ? "text-slate-700" : "text-slate-400"}>
                        {item.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Surface>
          )}

          {/* ── Les personnes ────────────────────────────────────────────── */}
          {(proprietaire || notaire) && (
            <Surface tone="raised" className="p-4 sm:p-5">
              <div className="mb-4 flex items-center gap-2.5">
                <IconTile icon={UserRound} tone="blue" size="sm" />
                <MicroLabel>Vos interlocuteurs</MicroLabel>
              </div>
              {/* Pas d'adresse électronique : l'échange avec le notaire passe
                  par la messagerie du dossier, qui garde une trace et rattache
                  les pièces au bail. */}
              <FieldGrid>
                {proprietaire && <ReadField label="Propriétaire" value={proprietaireName} />}
                {notaire && <ReadField label="Notaire" value={notaire.name} />}
              </FieldGrid>
            </Surface>
          )}

          {/* ── Documents ────────────────────────────────────────────────── */}
          {bail.documents.length > 0 && (
            <Surface tone="raised" className="p-4 sm:p-5">
              <div className="mb-4 flex items-center gap-2.5">
                <IconTile icon={ScanSearch} tone="blue" size="sm" />
                <MicroLabel>
                  Documents · {bail.documents.length}
                </MicroLabel>
              </div>
              <div className="space-y-2">
                {/* Plusieurs fichiers pour une même pièce : empilés, comme dans l'espace notaire. */}
                {groupDocumentsByKind(bail.documents).map((group) => {
                  const rows = group.map((doc) => (
                    <div
                      key={doc.id}
                      className={cn(
                        "flex items-center justify-between gap-3 bg-white px-3 py-2.5",
                        group.length === 1 && "rounded-xl border border-slate-200/80",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                        <span className="truncate text-[13px] font-medium text-slate-800">
                          {getDocumentLabel(doc.kind)}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11.5px] tabular-nums text-slate-400">
                        <LocalDateTime value={doc.createdAt} />
                      </span>
                    </div>
                  ));
                  return group.length > 1 ? (
                    <FileStack key={group[0].kind} cardClassName="border-slate-200/80 bg-white">
                      {rows}
                    </FileStack>
                  ) : (
                    rows
                  );
                })}
              </div>
            </Surface>
          )}
          </div>
        </div>
      </OwnerCanvas>
    </>
  );
}
