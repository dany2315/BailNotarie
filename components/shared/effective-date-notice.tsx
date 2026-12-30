import { effectiveDateInPast } from "@/lib/bail/dates";
import { formatDateFr } from "@/lib/utils/bail-duration";

/**
 * Avertissement (jamais bloquant) sous la date de prise d'effet quand elle est passée : permise pour un
 * locataire déjà en place, elle peut aussi être une faute de frappe. Avec `endDate`, signale en plus une
 * durée initiale déjà écoulée.
 */
export function EffectiveDateNotice({ value, endDate }: { value: Date | string | null | undefined; endDate?: Date | null }) {
  if (!effectiveDateInPast(value)) return null;
  return (
    <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] leading-snug text-amber-900">
      Cette date est passée : gardez-la uniquement si le locataire occupe déjà le logement ou le local.
      {endDate && effectiveDateInPast(endDate) && (
        <> La durée initiale du bail s&apos;est terminée le {formatDateFr(endDate)} : le notaire précisera la durée à retenir.</>
      )}
    </p>
  );
}
