"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";

import type { ClientComplementRequest } from "@/lib/actions/complement-requests";
import { complementCountLabel } from "@/lib/utils/complement";
import { TodoRow } from "./owner-todo";
import { Surface, type Tone } from "./owner-ui";

/* =========================================================================
   Les demandes de complément (équipe ou notaire), vues depuis l'espace client.

   Une demande se montre partout où le client regarde son dossier : l'accueil,
   la liste des dossiers et la fiche du bail. Les mots et le lien sont les
   mêmes à chaque endroit, d'où ce module unique.
   ========================================================================= */

export type ComplementSpace = "proprietaire" | "locataire";

function hasFields(request: ClientComplementRequest) {
  return request.items.some((item) => item.type === "FIELD");
}

export function complementKicker(request: ClientComplementRequest) {
  if (request.origin === "NOTAIRE") return "À faire · Demande du notaire";
  return hasFields(request) ? "À faire · Demande de l'équipe" : "À faire · Pièces demandées";
}

/** Tout est déposé ou répondu : il ne reste qu'à envoyer la demande. */
export function complementReady(request: ClientComplementRequest) {
  return request.items.length > 0 && request.items.every((item) => item.status === "PROVIDED");
}

/** « 2 pièces à nous envoyer », « 1 information à compléter »… */
export function complementSummary(request: ClientComplementRequest) {
  if (complementReady(request)) return "Tout est prêt : il ne reste qu'à envoyer";
  return `${complementCountLabel(request.items.map((item) => ({ kind: item.type })))} ${hasFields(request) ? "à compléter" : "à nous envoyer"}`;
}

export function complementHref(request: ClientComplementRequest, space: ComplementSpace) {
  return `/client/${space}/demande/${request.id}`;
}

export function complementActionLabel(request: ClientComplementRequest) {
  if (complementReady(request)) return "Envoyer";
  return hasFields(request) ? "Compléter" : "Envoyer";
}

/** La carte « à faire » d'une demande, telle que l'accueil l'affiche. */
export function complementTodo(request: ClientComplementRequest, space: ComplementSpace) {
  return {
    key: `complement-${request.id}`,
    icon: FileText,
    tone: "amber" as Tone,
    kicker: complementKicker(request),
    title: request.propertyLabel || request.address.split(",")[0] || "Votre dossier",
    subtitle: null,
    message: complementReady(request)
      ? "Tout est prêt : vos réponses et vos documents sont enregistrés. Il ne reste qu'à les envoyer à l'équipe."
      : `${complementSummary(request)} : ${request.items.map((item) => item.label).join(" · ")}`,
    actionLabel: complementActionLabel(request),
    href: complementHref(request, space),
  };
}

/** En tête de la fiche d'un bail : ce qu'on attend du client sur ce dossier. */
export function ComplementRequestCards({
  requests,
  space,
  className,
}: {
  requests: ClientComplementRequest[];
  space: ComplementSpace;
  className?: string;
}) {
  if (requests.length === 0) return null;
  return (
    <Surface
      tone="raised"
      className={["divide-y divide-amber-200/60 overflow-hidden border-amber-300/80 bg-amber-50/40", className]
        .filter(Boolean)
        .join(" ")}
    >
      {requests.map((request) => {
        const { key, ...todo } = complementTodo(request, space);
        // Sur la fiche, le bien est déjà le titre de la page : on titre par ce qui est attendu.
        return <TodoRow key={key} {...todo} title={complementSummary(request)} message={request.items.map((item) => item.label).join(" · ")} />;
      })}
    </Surface>
  );
}

/* ---------- Dans la liste des dossiers ---------------------------------------- */

const BailRequestsContext = React.createContext<{
  space: ComplementSpace;
  byBail: Map<string, ClientComplementRequest[]>;
} | null>(null);

/** Donne aux lignes de la liste les demandes en attente, rangées par bail. */
export function ComplementRequestsProvider({
  requests,
  space,
  children,
}: {
  requests: ClientComplementRequest[];
  space: ComplementSpace;
  children: React.ReactNode;
}) {
  const value = React.useMemo(() => {
    const byBail = new Map<string, ClientComplementRequest[]>();
    for (const request of requests) {
      byBail.set(request.bailId, [...(byBail.get(request.bailId) ?? []), request]);
    }
    return { space, byBail };
  }, [requests, space]);
  return <BailRequestsContext.Provider value={value}>{children}</BailRequestsContext.Provider>;
}

export function useBailComplementRequests(bailId: string) {
  const context = React.useContext(BailRequestsContext);
  return context?.byBail.get(bailId) ?? [];
}

/** Sous la ligne d'un bail : la demande se voit sans déplier, avec son bouton. */
export function ComplementLineNotice({ bailId }: { bailId: string }) {
  const context = React.useContext(BailRequestsContext);
  const requests = context?.byBail.get(bailId) ?? [];
  if (!context || requests.length === 0) return null;
  return (
    <div className="space-y-1.5 px-4 pb-3 pl-[34px]">
      {requests.map((request) => (
        <Link
          key={request.id}
          href={complementHref(request, context.space)}
          className="group flex items-center gap-2.5 rounded-xl border border-amber-300/70 bg-amber-50 px-3 py-2 transition-colors hover:border-amber-400 hover:bg-amber-100/70"
        >
          <FileText className="h-4 w-4 shrink-0 text-amber-600" />
          <span className="min-w-0 flex-1">
            {/* Le nombre et l'action d'abord : sur téléphone, c'est tout ce qui tient. */}
            <span className="block text-[12.5px] font-semibold leading-tight text-amber-900">
              {complementSummary(request)}
              {request.origin === "NOTAIRE" && <span className="font-medium text-amber-800/80"> · demande du notaire</span>}
            </span>
            <span className="mt-0.5 block truncate text-[11.5px] leading-tight text-amber-800/80">
              {request.items.map((item) => item.label).join(" · ")}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-amber-900">
            {complementActionLabel(request)}
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>
      ))}
    </div>
  );
}
