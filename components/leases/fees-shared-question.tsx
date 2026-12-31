"use client";

import { ChoicePair } from "@/components/shared/choice-pair";
import { FEES_SHARED_OPTIONS, FEES_SHARED_QUESTION, formatBailCurrency, notaryFeesShares } from "@/lib/utils/notary-cost";

/** Partage des frais de notaire avec le locataire (bail d'habitation), avec les montants dès que le loyer est connu. */
export function FeesSharedQuestion({
  value,
  onChange,
  error,
  rentAmount,
}: {
  value: unknown;
  onChange: (value: "yes" | "no") => void;
  error?: string;
  rentAmount: number;
}) {
  const shares = rentAmount > 0 ? notaryFeesShares(rentAmount) : null;
  return (
    <div className="space-y-2">
      <ChoicePair
        id="notary-fees-shared"
        label={FEES_SHARED_QUESTION}
        hint={shares ? `Prix du bail notarié : ${formatBailCurrency(shares.total)}, tout compris (sans garant).` : undefined}
        options={FEES_SHARED_OPTIONS}
        value={value}
        error={error}
        onChange={onChange}
        stacked
      />
      {value === "yes" && (
        <p className="rounded-lg bg-primary/5 px-3 py-2 text-xs leading-relaxed text-foreground">
          {shares ? `${formatBailCurrency(shares.each)} pour vous, ${formatBailCurrency(shares.each)} pour votre locataire. ` : ""}
          Votre locataire en sera informé dans son récapitulatif.
        </p>
      )}
    </div>
  );
}
