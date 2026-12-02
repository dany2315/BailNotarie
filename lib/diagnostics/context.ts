import type { AssessContext } from "./assess";

/** Contexte des règles à partir du bien (fiche dossier et envoi au propriétaire : mêmes données). */
export function assessContextFor(
  property: {
    fullAddress?: string | null;
    postalCode?: string | null;
    housenumber?: string | null;
    surfaceM2?: unknown;
    dpeClass?: string | null;
    gesClass?: string | null;
    dpeDate?: Date | null;
    constructionPeriod?: string | null;
    electricityOver15Years?: boolean | null;
    hasGasInstallation?: boolean | null;
    gasOver15Years?: boolean | null;
    builtBefore1949?: boolean | null;
    permitBefore1997?: boolean | null;
    installationsDeclaredAt?: Date | null;
    installationsDeclaredBy?: string | null;
  } | null,
  commercial: boolean,
): AssessContext {
  return {
    commercial,
    property: property
      ? {
          fullAddress: property.fullAddress,
          postalCode: property.postalCode,
          housenumber: property.housenumber,
          surfaceM2: property.surfaceM2 != null ? Number(property.surfaceM2) : null,
          dpeClass: property.dpeClass,
          gesClass: property.gesClass,
          dpeDate: property.dpeDate,
          constructionPeriod: property.constructionPeriod,
          // Réponses du propriétaire (installations du logement, permis du local)
          electricityOver15Years: property.electricityOver15Years ?? null,
          hasGasInstallation: property.hasGasInstallation ?? null,
          gasOver15Years: property.gasOver15Years ?? null,
          builtBefore1949: property.builtBefore1949 ?? null,
          permitBefore1997: property.permitBefore1997 ?? null,
          installationsDeclaredAt: property.installationsDeclaredAt ?? null,
          installationsDeclaredBy: property.installationsDeclaredBy ?? null,
        }
      : null,
  };
}
