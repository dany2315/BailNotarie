"use client";

import { useMemo } from "react";

/**
 * Estimation des honoraires du notaire pour un bail d'habitation, utilisée partout
 * (formulaire propriétaire, espace client, simulateur, vitrine) :
 * moitié du loyer hors charges + frais notariés forfaitaires + une procuration par personne au bail.
 * Montant indicatif, sans TVA ajoutée par-dessus.
 */
export const NOTARY_RENT_SHARE = 0.5;
export const NOTARY_FIXED_FEES = 200;
export const PROCURATION_FEE = 40;

export const formatBailCurrency = (value: number) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(value);

/** Frais notariés hors procurations : moitié du loyer hors charges + frais forfaitaires. */
export function computeNotaryFeesWithoutProcurations(rentAmount: number): number {
  return Math.max(0, rentAmount) * NOTARY_RENT_SHARE + NOTARY_FIXED_FEES;
}

/** Coût des procurations : une par personne au bail. */
export function computeProcurationsCost(peopleCount: number): number {
  return Math.max(0, peopleCount) * PROCURATION_FEE;
}

/** Honoraires du notaire estimés à partir du loyer hors charges et du nombre de personnes au bail. */
export function computeBailNotaryCost(rentAmount: number, peopleCount: number): number {
  return computeNotaryFeesWithoutProcurations(rentAmount) + computeProcurationsCost(peopleCount);
}

/** Libellé court affiché sous le montant. */
export const BAIL_COST_FORMULA_HINT = `Estimation · procurations comprises (${PROCURATION_FEE} € par personne)`;

interface BailCostEstimateProps {
  rentAmount: number;
  peopleCount: number;
}

export function BailCostEstimate({ rentAmount, peopleCount }: BailCostEstimateProps) {
  const total = useMemo(() => computeBailNotaryCost(rentAmount, peopleCount), [rentAmount, peopleCount]);

  return (
    <div className="space-y-1.5 px-1">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-slate-700">Honoraires du notaire estimés</span>
        <span className="text-base font-bold text-slate-900 tabular-nums">{formatBailCurrency(total)}</span>
      </div>
      <p className="text-[11px] text-slate-500 leading-relaxed">{BAIL_COST_FORMULA_HINT}</p>
    </div>
  );
}
