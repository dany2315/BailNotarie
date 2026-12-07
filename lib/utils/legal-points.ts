// Clés des contrôles légaux du loyer (plafond, évolution à la relocation) : partagées par la fiche de l'équipe et
// le parcours du notaire. Elles changent dès qu'une donnée du calcul change, ce qui redemande la vérification.

import { pointKey } from "@/lib/utils/verification";

const isoDay = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString().slice(0, 10) : null);

export function rentRulePointKeys(input: {
  lease: any;
  property: any | null;
  surface: number | null;
  zoneCode: string | null;
  /** Justificatifs de la relocation déjà déposés (ids triés). */
  proofIds: string[];
}): { cap: string; relocation: string } {
  const { lease, property, surface, zoneCode, proofIds } = input;
  return {
    cap: pointKey("rules:plafond", [
      lease.rentAmount,
      surface,
      property?.inseeCode || null,
      zoneCode,
      property?.mainRooms ?? null,
      property?.constructionPeriod || null,
      lease.bailType,
      lease.rentSupplementReason || null,
      lease.rentCapExemption || null,
      isoDay(lease.effectiveDate),
    ]),
    relocation: pointKey("rules:relocation", [
      lease.rentAmount,
      property?.inseeCode || null,
      property?.dpeClass || null,
      lease.relocationLetBefore ?? null,
      isoDay(lease.previousTenantLeftAt),
      lease.previousRentAmount ?? null,
      lease.previousRentRevisedRecently ?? null,
      lease.rentIncreaseReason || null,
      lease.worksAmount ?? null,
      lease.neighborhoodRent ?? null,
      ...proofIds,
    ]),
  };
}
