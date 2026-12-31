import { formatBailCurrency, notaryFeesShares } from "@/lib/utils/notary-cost";
import { cn } from "@/lib/utils";

/** Récapitulatif du locataire : le propriétaire partage les frais de notaire, avec le prix total et sa part. */
export function TenantFeesNotice({ rentAmount, className }: { rentAmount: number; className?: string }) {
  const shares = rentAmount > 0 ? notaryFeesShares(rentAmount) : null;
  return (
    <div className={cn("rounded-lg border border-primary/20 bg-primary/5 p-4", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">Frais de notaire partagés</p>
        {shares && <p className="shrink-0 text-lg font-bold tabular-nums text-primary">{formatBailCurrency(shares.each)}</p>}
      </div>
      <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
        {shares
          ? `Le propriétaire partage les frais de notaire avec vous, moitié-moitié : le bail coûte ${formatBailCurrency(shares.total)} au total, votre part est de ${formatBailCurrency(shares.each)}. Vous la réglerez directement au notaire.`
          : "Le propriétaire partage les frais de notaire avec vous, moitié-moitié. Vous réglerez votre part directement au notaire."}
      </p>
    </div>
  );
}
