"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Owner } from "@/lib/affiliation/types";
import { Journey, MoneyPill, StepPill, euro } from "./pro-ui";
import { TILE } from "./pro-page";
import { useShare } from "./share-sheet";
import { QuietAction } from "@/components/client-v2/owner-ui";

const initials = (name: string) => name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();

export function OwnerRow({ owner, defaultOpen = false }: { owner: Owner; defaultOpen?: boolean }) {
  const [open, setOpen] = React.useState(defaultOpen);
  const share = useShare();
  const gain = owner.leases.filter((l) => l.money !== "annule").reduce((sum, lease) => sum + lease.amount, 0);
  const signed = owner.step === "signe";
  const waiting = ["invite", "inscrit", "dossier"].includes(owner.step) && !owner.complete;
  const invited = owner.step === "invite";

  return (
    <div className={cn(TILE, "overflow-hidden")}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50/80 active:bg-slate-100/70 sm:gap-4 sm:px-5">
        <span aria-hidden className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold", signed ? "bg-emerald-100 text-emerald-800" : "bg-[#4373f5]/10 text-[#2a4fd4]")}>
          {initials(owner.name)}
        </span>
        <span className="min-w-0 flex-1 sm:max-w-[13rem]">
          <span className="block break-words text-[15px] font-semibold leading-snug text-slate-900">{owner.name}</span>
          <span className="block truncate text-[13px] text-slate-600">{owner.email || (owner.via === "whatsapp" ? "Par WhatsApp" : "Avec votre lien")}</span>
        </span>
        <span className="hidden min-w-0 flex-1 sm:block">
          <Journey step={owner.step} />
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1 sm:w-[9.5rem]">
          <StepPill step={owner.step} />
          {invited && owner.via && <span className={cn("text-[13px]", owner.opened ? "font-semibold text-[#3563e9]" : "text-slate-600")}>{owner.opened ? "Lien ouvert" : "Pas encore ouvert"}</span>}
          {gain > 0 && (
            <span className={cn("text-[13px] font-semibold tabular-nums", signed ? "text-emerald-700" : "text-slate-600")}>
              {signed ? `${owner.leases.length > 1 ? `${owner.leases.length} baux, ` : ""}+${euro(gain)}` : `${euro(gain)} à venir`}
            </span>
          )}
        </span>
        <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200", open && "rotate-180")} />
      </button>
      {open && (
        <div className="lp-swap space-y-4 border-t border-slate-100 bg-[#f7f9ff] px-4 py-4 sm:px-5">
          {owner.step === "sans_suite" ? (
            <p className="text-[14px] text-slate-700">Ce propriétaire a arrêté sa demande. S&apos;il revient plus tard, il reste rattaché à vous.</p>
          ) : (
            <Journey step={owner.step} labels />
          )}
          {owner.leases.length > 0 && (
            <ul className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-white">
              {owner.leases.map((lease) => (
                <li key={lease.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13.5px]">
                  <span className="min-w-0 text-slate-800">
                    Bail {lease.kind === "habitation" ? "d'habitation" : "commercial"}
                    {lease.date && <span className="text-slate-600">, signé le {lease.date}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-2.5">
                    <span className="font-semibold tabular-nums text-slate-900">{euro(lease.amount)}</span>
                    <MoneyPill status={lease.money} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-slate-600">{invited ? `Envoyé${owner.via === "whatsapp" ? " par WhatsApp" : " par e-mail"} le ${owner.since}. ${owner.opened ? `Lien ouvert le ${owner.opened}, pas encore inscrit.` : "Le lien n'a pas encore été ouvert."}` : `Dernière étape : ${owner.since}`}</p>
            {waiting && <QuietAction className="h-11 px-4 text-[13.5px]" onClick={() => share("whatsapp", owner)}>Relancer</QuietAction>}
          </div>
        </div>
      )}
    </div>
  );
}
