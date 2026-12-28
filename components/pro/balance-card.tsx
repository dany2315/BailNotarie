"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useProData } from "@/lib/affiliation/pro-store";
import { MIN_WITHDRAWAL, TIER_AFTER } from "@/lib/affiliation/types";
import { AnimatedEuro, euro } from "./pro-ui";

const GOAL = TIER_AFTER;

/** Le bleu et la trame du grand bloc final de l'accueil, au service d'un seul chiffre. */
export function BlueSlab({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative isolate overflow-hidden rounded-[26px] bg-gradient-to-br from-[#3f6cf0] via-[#3563e9] to-[#2850cf] text-white shadow-[0_30px_70px_-36px_rgba(30,58,138,0.75)]", className)}>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          backgroundImage: "linear-gradient(to right, rgba(255,255,255,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.09) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
          maskImage: "radial-gradient(ellipse 80% 90% at 85% 0%, black 20%, transparent 78%)",
          WebkitMaskImage: "radial-gradient(ellipse 80% 90% at 85% 0%, black 20%, transparent 78%)",
        }}
      />
      {children}
    </div>
  );
}

export function BalanceCard({ onWithdraw, stacked = false }: { onWithdraw?: () => void; stacked?: boolean }) {
  const { balance, coming, requested, signedHousing, rates, suspended, companyPending } = useProData();
  const left = Math.max(GOAL - signedHousing, 0);
  const ready = balance >= MIN_WITHDRAWAL;
  const cta = "group inline-flex h-12 items-center justify-between gap-5 rounded-full bg-white pl-6 pr-1.5 text-[14.5px] font-semibold text-[#1f45c4] transition-[transform,background-color] hover:bg-[#eef3ff] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#3563e9]";
  const arrow = (
    <span className="flex size-9 items-center justify-center rounded-full bg-[#3563e9] text-white transition-transform duration-300 group-hover:rotate-45">
      <ArrowUpRight className="h-4 w-4" />
    </span>
  );

  return (
    <BlueSlab className="h-full">
      <div className={cn("grid h-full gap-7 p-6 sm:p-8", stacked ? "content-between" : "md:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] md:items-end")}>
        <div>
          <p className="text-[14px] font-medium text-white/85">Votre solde</p>
          <p className="mt-1 text-[clamp(3.5rem,13vw,5.5rem)] font-semibold leading-[0.95] tracking-[-0.05em]">
            <AnimatedEuro value={balance} />
          </p>
          <p className="mt-3 min-h-[1.5rem] text-[15px] text-white/90">
            {coming > 0 ? <><strong className="font-semibold text-white">{euro(coming)}</strong> en route</> : "Votre premier gain arrive avec le premier bail signé"}
            {requested > 0 && <>, {euro(requested)} en cours de versement</>}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
            {suspended ? (
              <p className="rounded-full bg-white/15 px-4 py-2.5 text-[13.5px] font-medium">Compte suspendu, retraits bloqués</p>
            ) : companyPending ? (
              <p className="rounded-full bg-white/15 px-4 py-2.5 text-[13.5px] font-medium">Retraits ouverts dès que votre société est vérifiée</p>
            ) : ready ? (
              onWithdraw ? (
                <button type="button" onClick={onWithdraw} className={cta}>Demander un retrait{arrow}</button>
              ) : (
                <Link href="/pro/espace/retraits" className={cta}>Demander un retrait{arrow}</Link>
              )
            ) : (
              <p className="rounded-full bg-white/15 px-4 py-2.5 text-[13.5px] font-medium">Retrait possible dès 30 €</p>
            )}
          </div>
        </div>
        <div>
          <p className="text-[15px] font-semibold leading-snug">
            {left > 0 ? `Plus que ${left} bail${left > 1 ? "s" : ""} signé${left > 1 ? "s" : ""} pour passer à ${euro(rates.palier)}`.replace("bails", "baux") : `Vous touchez maintenant ${euro(rates.palier)} par bail`}
          </p>
          <div className="mt-3 flex gap-1" role="img" aria-label={`${Math.min(signedHousing, GOAL)} baux d'habitation signés sur ${GOAL}`}>
            {Array.from({ length: GOAL }, (_, i) => (
              <span key={i} className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/22">
                <span className={cn("block h-full origin-left rounded-full bg-white transition-transform duration-700 ease-out", i < signedHousing ? "scale-x-100" : "scale-x-0")} />
              </span>
            ))}
          </div>
          <p className="mt-2.5 text-[13px] leading-snug text-white/85">
            {euro(rates.habitation)} par bail d&apos;habitation, {euro(rates.palier)} à partir du 11e, {euro(rates.commercial)} par bail commercial.
          </p>
        </div>
      </div>
    </BlueSlab>
  );
}
