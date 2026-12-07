// Contrôles légaux montrés au notaire dans son parcours : mêmes calculs et mêmes clés que la fiche de l'équipe
// (plafond, évolution du loyer, DPE, dépôt de garantie, règles du bail commercial), résumés en quelques mots.
// Pas de "use server" : appelé par la vue du dossier, après le contrôle d'accès.

import { assessRentRules } from "@/lib/rent-rules";
import { assessDpe } from "@/lib/utils/dpe";
import { commercialComplianceRules } from "@/lib/utils/commercial-compliance";
import { relocationSummaryLines } from "@/lib/utils/rent-relocation";
import { rentCapBlocking } from "@/lib/rent-cap";
import { rentRulePointKeys } from "@/lib/utils/legal-points";
import { NOTAIRE_KEY_PREFIX, pointKey } from "@/lib/utils/verification";
import { isFurnishedBail } from "@/lib/rules/dossier-rules";

export interface NotaireLegalCheck {
  id: string;
  title: string;
  /** Le résultat, en une ou deux phrases. */
  lines: string[];
  tone: "ok" | "warn" | "block";
  /** Calculé par le logiciel : rien à valider. */
  auto: boolean;
  /** Clé de la validation du notaire (absente quand c'est calculé). */
  pointKey: string | null;
  verified: boolean;
  /** Validé par l'équipe (date ISO). */
  teamAt: string | null;
}

const euros = (value: number) =>
  `${value.toLocaleString("fr-FR", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }).replace(/[  ]/g, " ")} €`;
const day = (value: Date | string) => new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

/**
 * `checks` : validations du bail (clé → date). Celles du notaire commencent par « notaire: ».
 */
export async function notaireLegalChecks(bail: any, checks: Map<string, Date>): Promise<NotaireLegalCheck[]> {
  const property = bail?.property ?? null;
  if (!bail || !property) return [];
  const commercial = bail.bailFamily === "COMMERCIAL";
  const out: NotaireLegalCheck[] = [];
  const add = (check: Omit<NotaireLegalCheck, "verified" | "teamAt" | "pointKey"> & { key?: string }) => {
    const { key, ...rest } = check;
    const team = key && !rest.auto ? checks.get(key) : undefined;
    out.push({
      ...rest,
      pointKey: key && !rest.auto ? `${NOTAIRE_KEY_PREFIX}${key}` : null,
      verified: !!key && !rest.auto && checks.has(`${NOTAIRE_KEY_PREFIX}${key}`),
      teamAt: team ? team.toISOString() : null,
    });
  };

  if (!commercial) {
    const rules = await assessRentRules({ property, bail }).catch(() => null);
    const surface = property.surfaceM2 ? Number(property.surfaceM2) : null;
    const relocation = rules?.relocation ?? null;
    const proofIds = (bail.documents ?? [])
      .filter((doc: any) => relocation?.proofs.includes(doc.kind))
      .map((doc: any) => doc.id)
      .sort();
    const keys = rentRulePointKeys({ lease: bail, property, surface, zoneCode: rules?.cap?.zone?.code || null, proofIds });

    // Plafond de loyer.
    const cap = rules?.cap ?? null;
    if (cap) {
      const capAuto =
        !cap.effectiveDateMissing &&
        ((cap.status === "ok" && cap.validity === "in") || (cap.status === "not_concerned" && cap.notConcerned !== "no_address"));
      const blocking = rentCapBlocking(cap) || !!rules?.supplement.forbidden;
      const lines: string[] = [];
      if (!cap.territory) {
        lines.push(
          cap.notConcerned === "no_address"
            ? "Adresse non localisée : vérifiez si la commune est soumise à l'encadrement."
            : "Commune non soumise à l'encadrement des loyers.",
        );
      } else if (cap.notConcerned === "exempt") {
        lines.push(`${cap.territory.label} : logement exclu de l'encadrement.`);
      } else if (cap.notConcerned === "outside_perimeter") {
        lines.push(`${cap.territory.label} : logement hors du périmètre encadré.`);
      } else if (cap.maxRent != null) {
        lines.push(`Loyer ${euros(cap.rent)} hors charges, plafond ${euros(cap.maxRent)} (${cap.territory.label}).`);
        if (bail.rentSupplementReason) lines.push(`Complément de loyer justifié : ${bail.rentSupplementReason}.`);
      } else {
        lines.push(`${cap.territory.label} : plafond à contrôler avec le simulateur officiel.`);
      }
      if (rules?.supplement.forbidden) lines.push("Complément de loyer interdit (logement classé F ou G).");
      add({
        id: "plafond",
        key: keys.cap,
        title: "Plafond de loyer",
        lines,
        tone: blocking ? "block" : cap.status === "ok" || cap.status === "not_concerned" ? "ok" : "warn",
        auto: capAuto && !blocking,
      });
    }

    // Évolution du loyer à la relocation (zone tendue).
    if (relocation) {
      // Adresse non localisée : le logiciel ne sait pas si la commune est en zone tendue, c'est au notaire de le dire.
      const auto = relocation.status === "not_concerned" && relocation.notConcerned !== "no_address";
      const lines =
        relocation.notConcerned === "no_address"
          ? ["Adresse non localisée : vérifiez si la commune est en zone tendue."]
          : relocation.notConcerned
            ? ["Commune hors zone tendue : le loyer est libre à la relocation."]
            : relocationSummaryLines(relocation);
      if (relocation.status === "over") lines.push(`Au-dessus du maximum de ${euros(relocation.overBy ?? 0)} par mois.`);
      if (relocation.status === "missing") lines.push(`À compléter : ${relocation.missing.join(", ")}.`);
      add({
        id: "relocation",
        key: keys.relocation,
        title: "Évolution du loyer",
        lines: lines.length > 0 ? lines : ["Rien à signaler."],
        tone: relocation.status === "over" ? "block" : relocation.status === "missing" || relocation.notConcerned === "no_address" ? "warn" : "ok",
        auto,
      });
    }
  }

  // Classe énergétique : calculée à partir du DPE.
  const dpe = assessDpe(property.dpeClass, property.dpeDate, undefined, { commercial });
  add({
    id: "dpe",
    title: "Classe énergétique",
    lines: [
      property.dpeClass
        ? `Classe ${property.dpeClass}${dpe.validUntil ? `, DPE valable jusqu'au ${day(dpe.validUntil)}` : ""}.`
        : "Classe non renseignée.",
      ...(dpe.message ? [dpe.message] : dpe.warning ? [dpe.warning] : []),
    ],
    tone: dpe.blocking ? "block" : dpe.warning ? "warn" : "ok",
    auto: true,
  });

  // Dépôt de garantie : un mois de loyer hors charges (location vide), deux mois (meublée).
  if (!commercial && bail.rentAmount > 0) {
    const months = isFurnishedBail(bail.bailType) ? 2 : 1;
    const deposit = Number(bail.securityDeposit ?? 0);
    const max = bail.rentAmount * months;
    add({
      id: "depot",
      title: "Dépôt de garantie",
      lines: [
        deposit > 0 ? `${euros(deposit)}, maximum légal ${euros(max)} (${months} mois de loyer hors charges).` : "Pas de dépôt de garantie.",
        ...(deposit > max ? [`Au-dessus du maximum de ${euros(deposit - max)}.`] : []),
      ],
      tone: deposit > max ? "block" : "ok",
      auto: true,
    });
  }

  // Bail commercial : règles du Code de commerce.
  if (commercial) {
    const owner = (bail.parties ?? []).find((p: any) => p.profilType === "PROPRIETAIRE") ?? null;
    const tenant = (bail.parties ?? []).find((p: any) => p.profilType === "LOCATAIRE") ?? null;
    for (const rule of commercialComplianceRules({ bail, terms: bail.commercialTerms ?? null, owner, tenant })) {
      const facts =
        rule.view?.kind === "facts"
          ? rule.view.facts.map((fact) => `${fact.label} : ${fact.values.join(", ")}`)
          : rule.view?.kind === "split"
            ? rule.view.groups.map((group) => `${group.label} : ${group.items.map((item) => item.label.toLowerCase()).join(", ")}`)
            : [];
      add({
        id: `commercial-${rule.id}`,
        key: pointKey(`rules:commercial:${rule.id}`, rule.values),
        title: rule.label,
        lines: [...(rule.note ? [rule.note] : []), ...facts.slice(0, 3), ...rule.warnings.slice(0, 2)],
        tone: rule.missing ? "block" : rule.warnings.length > 0 ? "warn" : "ok",
        auto: rule.auto,
      });
    }
  }
  return out;
}
