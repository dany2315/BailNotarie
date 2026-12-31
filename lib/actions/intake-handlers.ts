// Pas de "use server" : ces fonctions reçoivent un clientId sans vérifier de lien d'intake. Elles
// ne sont appelées que depuis savePartialIntake (lib/actions/intakes.ts), qui a déjà validé le
// lien ; exposées en server actions, elles seraient appelables depuis le navigateur.

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ClientType, ProfilType, CompletionStatus, BailType, BailFamille, BailStatus, PropertyStatus, EnergyClass } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import { handleDocumentsInTransaction } from "./intakes";
import { triggerTenantFormEmail } from "@/lib/inngest/helpers";
import { updatePropertyZoneStatus } from "@/lib/services/zone-tendue";
import { ensurePropertyGeocoded } from "@/lib/geocode";
import { OWNER_PERIODS } from "@/lib/utils/rent-cap";
import { assessRentRules } from "@/lib/rent-rules";
import { rentRulesFromForm } from "@/lib/utils/rent-draft";
import { euros } from "@/lib/utils/rent-relocation";
import { commercialTermsFromForm, entrepriseCommercialFields } from "@/lib/utils/commercial-terms";
import { entrepriseRegistryFields } from "@/lib/services/company-registry";
import { readAgreementSnapshot, settleTenantAgreement } from "@/lib/bail/tenant-agreement";
import { installationsFromForm } from "@/lib/utils/installations";
import { DATES_REQUIRED_WITH_TENANT, assertEffectiveDate, assertPaymentDay, effectiveDateGiven, missingTenantDates } from "@/lib/bail/dates";
import { computeBailEndDate } from "@/lib/utils/bail-duration";

/**
 * Pièces principales (1 à 4, 4 = « 4 et plus »), époque de construction et classe énergétique,
 * ou undefined si absentes ou invalides.
 */
function rentCategory(payload: any): { mainRooms?: number; constructionPeriod?: string; dpeClass?: EnergyClass } {
  const out: { mainRooms?: number; constructionPeriod?: string; dpeClass?: EnergyClass } = {};
  const rooms = Number(payload.propertyMainRooms);
  if (Number.isInteger(rooms) && rooms >= 1 && rooms <= 4) out.mainRooms = rooms;
  if ((OWNER_PERIODS as readonly string[]).includes(payload.propertyConstructionPeriod)) {
    out.constructionPeriod = payload.propertyConstructionPeriod;
  }
  if ((Object.values(EnergyClass) as string[]).includes(payload.propertyDpeClass)) {
    out.dpeClass = payload.propertyDpeClass as EnergyClass;
  }
  return out;
}

/**
 * Installations du logement (électricité, gaz, avant 1949) ou permis du local : réponses du propriétaire,
 * avec la date. Rien n'est écrit tant qu'aucune question n'a de réponse (jamais d'effacement).
 */
function installationsDetails(payload: any, intakeLink: any): Record<string, unknown> {
  const family = payload.bailFamily || intakeLink.bail?.bailFamily || intakeLink.bailFamilyPreference;
  const answers = installationsFromForm(payload, {
    commercial: family === BailFamille.COMMERCIAL,
    period: payload.propertyConstructionPeriod || intakeLink.property?.constructionPeriod,
  });
  if (!answers) return {};
  const previous = intakeLink.property;
  const changed =
    !previous ||
    (Object.keys(answers) as Array<keyof typeof answers>).some((key) => (previous[key] ?? null) !== answers[key]) ||
    previous.installationsDeclaredBy !== "OWNER";
  return changed ? { ...answers, installationsDeclaredAt: new Date(), installationsDeclaredBy: "OWNER" } : {};
}

/**
 * Copropriété (syndic) et lotissement (ancienneté) : écrits seulement quand le formulaire les envoie.
 */
function legalStatusDetails(payload: any): {
  syndicName?: string | null;
  syndicEmail?: string | null;
  syndicPhone?: string | null;
  subdivisionOver10Years?: string | null;
  designationUpToDate?: string | null;
  designationChanges?: string | null;
  inShoppingCenter?: boolean | null;
  complexType?: string | null;
  outbuildings?: string | null;
} {
  const out: ReturnType<typeof legalStatusDetails> = {};
  const text = (value: unknown, max: number) =>
    typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
  if (payload.propertySyndicName !== undefined) out.syndicName = text(payload.propertySyndicName, 200);
  if (payload.propertySyndicEmail !== undefined) out.syndicEmail = text(payload.propertySyndicEmail, 200);
  if (payload.propertySyndicPhone !== undefined) out.syndicPhone = text(payload.propertySyndicPhone, 30);
  // Même contrôle que les autres adresses et numéros (m5).
  if (out.syndicEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.syndicEmail)) throw new Error("E-mail du syndic invalide");
  if (out.syndicPhone && !isValidPhoneNumberSafe(out.syndicPhone)) throw new Error("Numéro de téléphone du syndic invalide");
  if (out.syndicPhone) out.syndicPhone = normalizePhoneNumber(out.syndicPhone);
  if (payload.propertySubdivisionOver10Years !== undefined) {
    out.subdivisionOver10Years = ["YES", "NO", "UNKNOWN"].includes(payload.propertySubdivisionOver10Years)
      ? payload.propertySubdivisionOver10Years
      : null;
  }
  if (payload.propertyDesignationUpToDate !== undefined) {
    Object.assign(out, designationColumns(payload.propertyDesignationUpToDate, payload.propertyDesignationChanges));
  }
  // Bail commercial : centre commercial ou ensemble immobilier, dépendances
  if (payload.propertyInShoppingCenter !== undefined) {
    const value = payload.propertyInShoppingCenter;
    const complexType =
      value === "estate_complex" ? "ESTATE_COMPLEX" : value === "shopping_center" || value === "yes" || value === true ? "SHOPPING_CENTER" : null;
    out.inShoppingCenter = complexType ? true : value === false || value === "no" ? false : null;
    out.complexType = complexType;
  }
  if (payload.propertyOutbuildings !== undefined) out.outbuildings = text(payload.propertyOutbuildings, 1000);
  return out;
}

/**
 * Réponses du contrôle du loyer (étape « Loyer & charges ») : relocation en zone tendue et
 * complément de loyer. Le loyer est contrôlé avec le même moteur que la fiche admin ; au-dessus
 * du maximum, l'enregistrement est refusé. Retourne les colonnes du bail à écrire.
 */
async function rentRulesUpdate(intakeLink: any, payload: any, rentAmount: number | undefined) {
  if (payload.rentRules === undefined || !intakeLink.propertyId) return {};
  const answers = rentRulesFromForm(payload.rentRules ?? {});
  const rent = rentAmount ?? intakeLink.bail?.rentAmount ?? 0;
  const property = await prisma.property.findUnique({ where: { id: intakeLink.propertyId } });
  if (!property || !rent) return { ...answers, rentSupplementAmount: null };
  const check = await assessRentRules({
    property,
    bail: {
      rentAmount: rent,
      bailType: payload.bailType || intakeLink.bail?.bailType || BailType.BAIL_NU_3_ANS,
      bailFamily: payload.bailFamily || intakeLink.bail?.bailFamily || BailFamille.HABITATION,
      effectiveDate: effectiveDateGiven(intakeLink.bail ?? {}) ? intakeLink.bail?.effectiveDate ?? null : null,
      rentCapExemption: intakeLink.bail?.rentCapExemption ?? null,
      ...answers,
    },
  });
  // Au-dessus du maximum (hors complément justifié) : refusé, même par « Enregistrer ».
  const tooHigh = check.overBy !== null && check.overBy > 0 && check.maxRent !== null;
  const supplementPossible = check.supplement.needed && !check.supplement.forbidden && check.relocation.status !== "over";
  if (tooHigh && !supplementPossible) {
    throw new Error(`Le loyer dépasse le maximum autorisé de ${euros(check.maxRent!)} hors charges : baissez-le pour continuer.`);
  }
  return {
    ...answers,
    // Loyer sous le plafond : pas de complément, l'ancien motif est retiré.
    rentSupplementReason: check.supplement.needed ? answers.rentSupplementReason : null,
    rentSupplementAmount: check.supplement.accepted ? check.supplement.amount : null,
    rentSupplementAt: check.supplement.accepted && answers.rentSupplementReason ? new Date() : null,
    rentSupplementByName: check.supplement.accepted && answers.rentSupplementReason ? "Propriétaire (formulaire)" : null,
  };
}
import { randomBytes } from "crypto";
import { birthDateIssue, regimeIfMarried } from "@/lib/utils/person-checks";
import { designationColumns } from "@/lib/utils/designation";
import { isValidPhoneNumberSafe, normalizePhoneNumber } from "@/lib/utils/phone-validation";
import { assertSurface } from "@/lib/utils/surface";

// ============================================================================
// HANDLERS POUR TENANT INTAKE
// ============================================================================

// Handler pour le step "clientType" du formulaire tenant
export async function handleTenantClientTypeStep(
  intakeLink: any,
  payload: any,
  clientId: string,
) {
  // Vérifier que le type est présent
  if (!payload.type) {
    throw new Error("Le type de client est requis");
  }

  await prisma.$transaction(async (tx) => {
    // Mettre à jour uniquement le type du client
    await tx.client.update({
      where: { id: clientId },
      data: { type: payload.type },
    });
  });

  return { success: true };
}

// Handler pour le step "clientInfo" du formulaire tenant
export async function handleTenantClientInfoStep(
  intakeLink: any,
  payload: any,
  clientId: string,
) {
  const effectivePayload = { ...payload };

  // Adresse de l'invitation (saisie par le propriétaire) = adresse de connexion du locataire : elle ne change
  // pas, et devient aussi l'e-mail de la société s'il choisit « Entreprise ». Écran et serveur appliquent la même règle.
  const invitationEmail = tenantInvitationEmail(intakeLink);
  if (invitationEmail) {
    effectivePayload.email = invitationEmail;
    if (Array.isArray(effectivePayload.persons) && effectivePayload.persons[0]) {
      effectivePayload.persons = [{ ...effectivePayload.persons[0], email: invitationEmail }, ...effectivePayload.persons.slice(1)];
    }
    if (effectivePayload.entreprise) effectivePayload.entreprise = { ...effectivePayload.entreprise, email: invitationEmail };
  }

  // Vérifications d'email avant la transaction
  await validateTenantEmails(intakeLink, effectivePayload, clientId);
  // Registre des entreprises : relu ici, hors transaction (appel réseau)
  const registry = effectivePayload.type === ClientType.PERSONNE_MORALE ? await entrepriseRegistryFields(effectivePayload.entreprise) : {};

  await prisma.$transaction(async (tx) => {
    const clientType = effectivePayload.type as ClientType;

    // Mettre à jour le type du client si nécessaire
    if (effectivePayload.type) {
      await tx.client.update({
        where: { id: clientId },
        data: { type: effectivePayload.type },
      });
    }

    // Gérer Person/Entreprise selon le type
    if (clientType === ClientType.PERSONNE_PHYSIQUE) {
      await handleTenantPersons(tx, intakeLink, effectivePayload, clientId);
    } else if (clientType === ClientType.PERSONNE_MORALE) {
      await handleTenantEntreprise(tx, intakeLink, effectivePayload, clientId, registry);
    }
  });

  return { success: true };
}

// Handler pour le step "documents" du formulaire tenant
export async function handleTenantDocumentsStep(
  intakeLink: any,
  payload: any,
  clientId: string,
) {
  await prisma.$transaction(async (tx) => {
    await handleDocumentsInTransaction(tx, payload, clientId, intakeLink);
  });

  return { success: true };
}

// Handler legacy pour compatibilité (sans stepId)
export async function handleTenantLegacySave(
  intakeLink: any,
  payload: any,
  clientId: string,
) {
  // Utiliser la logique complète de l'ancienne fonction
  await validateTenantEmails(intakeLink, payload, clientId);
  // Registre des entreprises : relu ici, hors transaction (appel réseau)
  const registry = payload.type === ClientType.PERSONNE_MORALE ? await entrepriseRegistryFields(payload.entreprise) : {};

  await prisma.$transaction(async (tx) => {
    const clientType = payload.type as ClientType;

    if (payload.type) {
      await tx.client.update({
        where: { id: clientId },
        data: { type: payload.type },
      });
    }

    if (clientType === ClientType.PERSONNE_PHYSIQUE) {
      await handleTenantPersons(tx, intakeLink, payload, clientId);
    } else if (clientType === ClientType.PERSONNE_MORALE) {
      await handleTenantEntreprise(tx, intakeLink, payload, clientId, registry);
    }

    await handleDocumentsInTransaction(tx, payload, clientId, intakeLink);
  });

  return { success: true };
}

// ============================================================================
// HANDLERS POUR OWNER INTAKE
// ============================================================================

// Handler pour le step "clientType" du formulaire owner
export async function handleOwnerClientTypeStep(
  intakeLink: any,
  payload: any,
  clientId: string,
) {
  if (!payload.type) {
    throw new Error("Le type de client est requis");
  }

  await prisma.$transaction(async (tx) => {
    await tx.client.update({
      where: { id: clientId },
      data: { type: payload.type },
    });
  });

  return { success: true };
}

// Handler pour le step "clientInfo" du formulaire owner
export async function handleOwnerClientInfoStep(
  intakeLink: any,
  payload: any,
  clientId: string,
) {
  const effectivePayload = payload;

  // Vérifications d'email avant la transaction
  await validateOwnerEmails(intakeLink, effectivePayload, clientId);
  // Registre des entreprises : relu ici, hors transaction (appel réseau)
  const registry = effectivePayload.type === ClientType.PERSONNE_MORALE ? await entrepriseRegistryFields(effectivePayload.entreprise) : {};

  await prisma.$transaction(async (tx) => {
    const clientType = effectivePayload.type as ClientType;

    if (effectivePayload.type) {
      await tx.client.update({
        where: { id: clientId },
        data: { type: effectivePayload.type },
      });
    }

    if (clientType === ClientType.PERSONNE_PHYSIQUE) {
      await handleOwnerPersons(tx, intakeLink, effectivePayload, clientId);
    } else if (clientType === ClientType.PERSONNE_MORALE) {
      await handleOwnerEntreprise(tx, intakeLink, effectivePayload, clientId, registry);
    }
  });

  return { success: true };
}

// Handler pour le step "property" du formulaire owner
export async function handleOwnerPropertyStep(
  intakeLink: any,
  payload: any,
  clientId: string,
) {
  // Variable pour stocker le propertyId après la transaction (nécessaire pour updatePropertyZoneStatus)
  let finalPropertyId: string | null = null;

  await prisma.$transaction(async (tx) => {
    let propertyId = intakeLink.propertyId;

    if (propertyId && intakeLink.property) {
      const updateData: any = {};
      if (payload.propertyLabel) updateData.label = payload.propertyLabel;
      if (payload.propertyFullAddress) updateData.fullAddress = payload.propertyFullAddress;
      if (payload.propertySurfaceM2) {
        assertSurface(payload.propertySurfaceM2);
        updateData.surfaceM2 = new Decimal(payload.propertySurfaceM2);
      }
      if (payload.propertyType) updateData.type = payload.propertyType;
      if (payload.propertyLegalStatus) updateData.legalStatus = payload.propertyLegalStatus;
      // Jamais d'effacement : une valeur absente laisse celle déjà connue (saisie par l'équipe).
      Object.assign(updateData, rentCategory(payload));
      Object.assign(updateData, legalStatusDetails(payload));
      Object.assign(updateData, installationsDetails(payload, intakeLink));
      if (payload.propertyStatus) updateData.status = payload.propertyStatus;
      // Données géographiques enrichies - normaliser les chaînes vides en null
      if (payload.propertyHousenumber !== undefined) {
        updateData.housenumber = payload.propertyHousenumber && payload.propertyHousenumber.trim() ? payload.propertyHousenumber.trim() : null;
      }
      if (payload.propertyStreet !== undefined) {
        updateData.street = payload.propertyStreet && payload.propertyStreet.trim() ? payload.propertyStreet.trim() : null;
      }
      if (payload.propertyCity !== undefined) {
        updateData.city = payload.propertyCity && payload.propertyCity.trim() ? payload.propertyCity.trim() : null;
      }
      if (payload.propertyPostalCode !== undefined) {
        updateData.postalCode = payload.propertyPostalCode && payload.propertyPostalCode.trim() ? payload.propertyPostalCode.trim() : null;
      }
      if (payload.propertyDistrict !== undefined) {
        updateData.district = payload.propertyDistrict && payload.propertyDistrict.trim() ? payload.propertyDistrict.trim() : null;
      }
      if (payload.propertyInseeCode !== undefined) {
        updateData.inseeCode = payload.propertyInseeCode && payload.propertyInseeCode.trim() ? payload.propertyInseeCode.trim() : null;
      }
      if (payload.propertyDepartment !== undefined) {
        updateData.department = payload.propertyDepartment && payload.propertyDepartment.trim() ? payload.propertyDepartment.trim() : null;
      }
      if (payload.propertyRegion !== undefined) {
        updateData.region = payload.propertyRegion && payload.propertyRegion.trim() ? payload.propertyRegion.trim() : null;
      }
      if (payload.propertyLatitude !== undefined) updateData.latitude = payload.propertyLatitude ? new Decimal(payload.propertyLatitude) : null;
      if (payload.propertyLongitude !== undefined) updateData.longitude = payload.propertyLongitude ? new Decimal(payload.propertyLongitude) : null;

      await tx.property.update({
        where: { id: propertyId },
        data: updateData,
      });
    } else {
      const newProperty = await tx.property.create({
        data: {
          label: payload.propertyLabel || "",
          fullAddress: payload.propertyFullAddress || "",
          surfaceM2: payload.propertySurfaceM2 ? (assertSurface(payload.propertySurfaceM2), new Decimal(payload.propertySurfaceM2)) : null,
          type: payload.propertyType || null,
          legalStatus: payload.propertyLegalStatus || null,
          status: payload.propertyStatus || PropertyStatus.NON_LOUER,
          ...rentCategory(payload),
          ...legalStatusDetails(payload),
          ...installationsDetails(payload, intakeLink),
          ownerId: clientId,
          // Données géographiques enrichies - normaliser les chaînes vides en null
          housenumber: payload.propertyHousenumber && payload.propertyHousenumber.trim() ? payload.propertyHousenumber.trim() : null,
          street: payload.propertyStreet && payload.propertyStreet.trim() ? payload.propertyStreet.trim() : null,
          city: payload.propertyCity && payload.propertyCity.trim() ? payload.propertyCity.trim() : null,
          postalCode: payload.propertyPostalCode && payload.propertyPostalCode.trim() ? payload.propertyPostalCode.trim() : null,
          district: payload.propertyDistrict && payload.propertyDistrict.trim() ? payload.propertyDistrict.trim() : null,
          inseeCode: payload.propertyInseeCode && payload.propertyInseeCode.trim() ? payload.propertyInseeCode.trim() : null,
          department: payload.propertyDepartment && payload.propertyDepartment.trim() ? payload.propertyDepartment.trim() : null,
          region: payload.propertyRegion && payload.propertyRegion.trim() ? payload.propertyRegion.trim() : null,
          latitude: payload.propertyLatitude ? new Decimal(payload.propertyLatitude) : null,
          longitude: payload.propertyLongitude ? new Decimal(payload.propertyLongitude) : null,
        },
      });
      propertyId = newProperty.id;

      await tx.intakeLink.update({
        where: { id: intakeLink.id },
        data: { propertyId },
      });
    }

    finalPropertyId = propertyId;
  });

  // Vérifier et mettre à jour les indicateurs de zone tendue APRÈS la transaction
  // (updatePropertyZoneStatus utilise prisma directement, pas tx, donc le record doit être committé)
  if (finalPropertyId) {
    // Adresse enregistrée sans localisation (ancien brouillon) : localisée à partir du texte.
    await ensurePropertyGeocoded(finalPropertyId);
    const located = await prisma.property.findUnique({ where: { id: finalPropertyId }, select: { inseeCode: true, type: true } });
    if (located?.inseeCode && located.type) {
      await updatePropertyZoneStatus(finalPropertyId, located.inseeCode, located.type);
    }
  }

  return { success: true };
}

// Handler pour le step "bail" du formulaire owner
export async function handleOwnerBailStep(
  intakeLink: any,
  payload: any,
  clientId: string,
) {
  const rentAmountInput = Number.isFinite(parseInt(String(payload.bailRentAmount ?? ""), 10))
    ? parseInt(String(payload.bailRentAmount), 10)
    : undefined;
  const rentRulesData = await rentRulesUpdate(intakeLink, payload, rentAmountInput);

  await prisma.$transaction(async (tx) => {
    let bailId = intakeLink.bailId;
    const bailParties = [{ id: clientId }];

    // Mettre à jour la propriété avec les données de mobilier
    const propertyId = intakeLink.propertyId;
    if (propertyId) {
      const propertyUpdateData: any = {};
      
      // Champs de mobilier
      if (payload.hasLiterie !== undefined) propertyUpdateData.hasLiterie = payload.hasLiterie;
      if (payload.hasRideaux !== undefined) propertyUpdateData.hasRideaux = payload.hasRideaux;
      if (payload.hasPlaquesCuisson !== undefined) propertyUpdateData.hasPlaquesCuisson = payload.hasPlaquesCuisson;
      if (payload.hasFour !== undefined) propertyUpdateData.hasFour = payload.hasFour;
      if (payload.hasRefrigerateur !== undefined) propertyUpdateData.hasRefrigerateur = payload.hasRefrigerateur;
      if (payload.hasCongelateur !== undefined) propertyUpdateData.hasCongelateur = payload.hasCongelateur;
      if (payload.hasVaisselle !== undefined) propertyUpdateData.hasVaisselle = payload.hasVaisselle;
      if (payload.hasUstensilesCuisine !== undefined) propertyUpdateData.hasUstensilesCuisine = payload.hasUstensilesCuisine;
      if (payload.hasTable !== undefined) propertyUpdateData.hasTable = payload.hasTable;
      if (payload.hasSieges !== undefined) propertyUpdateData.hasSieges = payload.hasSieges;
      if (payload.hasEtageresRangement !== undefined) propertyUpdateData.hasEtageresRangement = payload.hasEtageresRangement;
      if (payload.hasLuminaires !== undefined) propertyUpdateData.hasLuminaires = payload.hasLuminaires;
      if (payload.hasMaterielEntretien !== undefined) propertyUpdateData.hasMaterielEntretien = payload.hasMaterielEntretien;

      // Mettre à jour la propriété seulement si des données de mobilier sont présentes
      if (Object.keys(propertyUpdateData).length > 0) {
        await tx.property.update({
          where: { id: propertyId },
          data: propertyUpdateData,
        });
      }
    }

    if (bailId && intakeLink.bail) {
      const updateData: any = {};
      if (payload.bailType) updateData.bailType = payload.bailType;
      if (payload.bailFamily) updateData.bailFamily = payload.bailFamily;
      // Un champ laissé vide (enregistrement d'une étape incomplète) ne remplace pas la valeur.
      const toInt = (value: unknown) => {
        const num = typeof value === "string" ? parseInt(value, 10) : Number(value);
        return Number.isFinite(num) ? num : undefined;
      };
      const rentAmount = toInt(payload.bailRentAmount);
      if (rentAmount !== undefined) updateData.rentAmount = rentAmount;
      const monthlyCharges = toInt(payload.bailMonthlyCharges);
      if (monthlyCharges !== undefined) updateData.monthlyCharges = monthlyCharges;
      const securityDeposit = toInt(payload.bailSecurityDeposit);
      if (securityDeposit !== undefined) updateData.securityDeposit = securityDeposit;
      if (payload.bailEffectiveDate) {
        updateData.effectiveDate = new Date(payload.bailEffectiveDate);
        assertEffectiveDate(updateData.effectiveDate, intakeLink.bail.effectiveDate ?? null);
      }
      if (payload.bailEndDate) updateData.endDate = new Date(payload.bailEndDate);
      if (payload.bailPaymentDay !== undefined) {
        assertPaymentDay(payload.bailPaymentDay, intakeLink.bail.paymentDay ?? null);
        updateData.paymentDay = typeof payload.bailPaymentDay === 'string'
          ? parseInt(payload.bailPaymentDay, 10) || null
          : payload.bailPaymentDay || null;
      }
      if (payload.bailNotaryFeesShared) updateData.notaryFeesShared = payload.bailNotaryFeesShared === "yes";
      Object.assign(updateData, rentRulesData);

      // Le locataire a pu confirmer des conditions que le propriétaire modifie ensuite dans son formulaire :
      // son accord est alors archivé et redemandé (même transaction).
      const agreement = await readAgreementSnapshot(tx, bailId);
      await tx.bail.update({
        where: { id: bailId },
        data: updateData,
      });
      await settleTenantAgreement(tx, bailId, agreement, { id: null, name: "Propriétaire (formulaire)" });
    } else {
      if (!propertyId) {
        throw new Error("PropertyId manquant pour créer le bail");
      }
      if (payload.bailEffectiveDate) assertEffectiveDate(new Date(payload.bailEffectiveDate));
      assertPaymentDay(payload.bailPaymentDay);

      const newBail = await tx.bail.create({
        data: {
          bailType: payload.bailType || BailType.BAIL_NU_3_ANS,
          bailFamily: payload.bailFamily || intakeLink.bailFamilyPreference || BailFamille.HABITATION,
          status: BailStatus.DRAFT,
          rentAmount: typeof payload.bailRentAmount === 'string'
            ? parseInt(payload.bailRentAmount, 10) || 0
            : payload.bailRentAmount || 0,
          monthlyCharges: typeof payload.bailMonthlyCharges === 'string'
            ? parseInt(payload.bailMonthlyCharges, 10) || 0
            : payload.bailMonthlyCharges || 0,
          securityDeposit: typeof payload.bailSecurityDeposit === 'string'
            ? parseInt(payload.bailSecurityDeposit, 10) || 0
            : payload.bailSecurityDeposit || 0,
          // Sans date saisie, la date d'effet reste vide (jamais la date du jour) : elle est demandée avec
          // le jour de paiement, une fois le locataire indiqué.
          effectiveDate: payload.bailEffectiveDate ? new Date(payload.bailEffectiveDate) : null,
          endDate: payload.bailEndDate ? new Date(payload.bailEndDate) : null,
          paymentDay: typeof payload.bailPaymentDay === 'string'
            ? parseInt(payload.bailPaymentDay, 10) || null
            : payload.bailPaymentDay || null,
          notaryFeesShared: payload.bailNotaryFeesShared ? payload.bailNotaryFeesShared === "yes" : null,
          ...rentRulesData,
          propertyId,
          parties: {
            connect: bailParties,
          },
        },
      });

      await tx.intakeLink.update({
        where: { id: intakeLink.id },
        data: { bailId: newBail.id },
      });
      bailId = newBail.id;
    }

    // Bail commercial : conditions propres (activité, loyer HT, charges, travaux…), jamais pour un bail d'habitation
    const family = payload.bailFamily || intakeLink.bail?.bailFamily || intakeLink.bailFamilyPreference;
    const commercialData = family === BailFamille.COMMERCIAL ? commercialTermsFromForm(payload.commercial) : {};
    if (bailId && Object.keys(commercialData).length > 0) {
      await tx.bailCommercialTerms.upsert({
        where: { bailId },
        create: { bailId, ...commercialData },
        update: commercialData,
      });
    }
  });

  return { success: true };
}

// Handler pour le step "tenant" du formulaire owner
export async function handleOwnerTenantStep(
  intakeLink: any,
  payload: any,
  clientId: string,
) {
  // Vérifier l'email du locataire
  if (payload.tenantEmail && typeof payload.tenantEmail === "string") {
    await validateTenantEmailForOwner(intakeLink, payload, clientId);
  }

  const tenantEmail = payload.tenantEmail?.trim().toLowerCase();
  if (!tenantEmail) {
    return { success: true }; // Pas de locataire à gérer
  }

  if (!intakeLink.bailId) {
    throw new Error("BailId manquant pour ajouter le locataire");
  }

  // Locataire indiqué : la date de prise d'effet et le jour de paiement se saisissent dans cette même étape
  // et sont exigés avant d'enregistrer le locataire (il recevra son formulaire avec ces conditions).
  const givenDate = payload.bailEffectiveDate ? new Date(payload.bailEffectiveDate) : null;
  const tenantEffectiveDate =
    givenDate && !Number.isNaN(givenDate.getTime())
      ? givenDate
      : effectiveDateGiven(intakeLink.bail ?? {})
        ? (intakeLink.bail.effectiveDate as Date)
        : null;
  const parsedDay = Number.parseInt(String(payload.bailPaymentDay ?? ""), 10);
  const tenantPaymentDay: number | null = Number.isFinite(parsedDay) ? parsedDay : intakeLink.bail?.paymentDay ?? null;
  if (missingTenantDates({ effectiveDate: tenantEffectiveDate, paymentDay: tenantPaymentDay }).length > 0) {
    throw new Error(DATES_REQUIRED_WITH_TENANT);
  }
  assertEffectiveDate(tenantEffectiveDate, intakeLink.bail?.effectiveDate ?? null);
  assertPaymentDay(payload.bailPaymentDay, intakeLink.bail?.paymentDay ?? null);
  // Date de fin : celle calculée par l'écran, sinon recalculée ici (type de bail + date de prise d'effet).
  const sentEndDate = payload.bailEndDate ? new Date(payload.bailEndDate) : null;
  const tenantEndDate =
    sentEndDate && !Number.isNaN(sentEndDate.getTime())
      ? sentEndDate
      : computeBailEndDate(
          tenantEffectiveDate,
          payload.bailType || intakeLink.bail?.bailType,
          Number.parseInt(String(payload.commercial?.derogatoryMonths ?? ""), 10) || null,
        );

  // Récupérer l'ancien email du locataire avant la transaction pour détecter les changements
  const existingTenant = intakeLink.bail?.parties?.find(
    (party: any) => party.profilType === ProfilType.LOCATAIRE
  );
  let oldTenantEmail: string | null = null;
  let tenantId: string | null = null;

  if (existingTenant) {
    tenantId = existingTenant.id;
    const tenantPerson = await prisma.person.findFirst({
      where: { clientId: existingTenant.id, isPrimary: true },
    });
    oldTenantEmail = tenantPerson?.email?.toLowerCase() || null;
  }

  // Exécuter la transaction pour créer/mettre à jour le locataire
  await prisma.$transaction(async (tx) => {
    // Les deux valeurs sont enregistrées avec le locataire, dans la même transaction. Si le locataire avait
    // déjà confirmé une autre date, son accord est archivé et redemandé.
    const datesAgreement = await readAgreementSnapshot(tx, intakeLink.bailId);
    await tx.bail.update({
      where: { id: intakeLink.bailId },
      data: {
        effectiveDate: tenantEffectiveDate,
        paymentDay: tenantPaymentDay,
        ...(tenantEndDate && !Number.isNaN(tenantEndDate.getTime()) ? { endDate: tenantEndDate } : {}),
      },
    });
    await settleTenantAgreement(tx, intakeLink.bailId, datesAgreement, { id: null, name: "Propriétaire (formulaire)" });

    if (existingTenant) {
      // Mettre à jour l'email de la personne primaire
      const tenantPerson = await tx.person.findFirst({
        where: { clientId: existingTenant.id, isPrimary: true },
      });
      if (tenantPerson && tenantPerson.email?.toLowerCase() !== tenantEmail) {
        const agreement = await readAgreementSnapshot(tx, intakeLink.bailId);
        await tx.person.update({
          where: { id: tenantPerson.id },
          data: { email: tenantEmail },
        });
        // Le formulaire part chez une autre personne : l'accord donné par la précédente ne vaut plus.
        await settleTenantAgreement(tx, intakeLink.bailId, agreement, { id: null, name: "Propriétaire (formulaire)" }, { tenantReplaced: true });
      }
    } else {
      // Créer un nouveau locataire
      const newTenant = await tx.client.create({
        data: {
          type: ClientType.PERSONNE_PHYSIQUE,
          profilType: ProfilType.LOCATAIRE,
          completionStatus: CompletionStatus.NOT_STARTED,
          persons: {
            create: {
              email: tenantEmail,
              isPrimary: true,
            },
          },
        },
      });

      tenantId = newTenant.id;

      // Connecter le locataire au bail
      await tx.bail.update({
        where: { id: intakeLink.bailId },
        data: {
          parties: {
            connect: [{ id: newTenant.id }],
          },
        },
      });
    }
  });

  // Après la transaction, gérer l'envoi d'email au locataire
  if (tenantId) {
    // Récupérer le bail avec le propertyId pour créer l'IntakeLink
    const bail = await prisma.bail.findUnique({
      where: { id: intakeLink.bailId },
      include: {
        property: true,
      },
    });

    if (!bail) {
      throw new Error("Bail introuvable");
    }

    // Vérifier si un IntakeLink existe déjà pour ce locataire et ce bail
    let tenantIntakeLink = await prisma.intakeLink.findFirst({
      where: {
        clientId: tenantId,
        bailId: intakeLink.bailId,
        target: "TENANT",
      },
    });

    // Déterminer si on doit envoyer l'email
    const shouldSendEmail = 
      !tenantIntakeLink || // Nouveau locataire, pas encore d'IntakeLink
      !tenantIntakeLink.formEmailSentAt ||
      (oldTenantEmail && oldTenantEmail !== tenantEmail); // Email a changé

    if (shouldSendEmail) {
      // Créer l'IntakeLink si nécessaire
      if (!tenantIntakeLink) {
        const token = randomBytes(32).toString("hex");
        // Utiliser propertyId du bail ou de l'intakeLink si disponible
        const propertyId = bail.propertyId || intakeLink.propertyId;
        tenantIntakeLink = await prisma.intakeLink.create({
          data: {
            token,
            target: "TENANT",
            clientId: tenantId,
            propertyId: propertyId,
            bailId: intakeLink.bailId,
            status: "PENDING",
          },
        });
      } else if (tenantIntakeLink.propertyId !== bail.propertyId && bail.propertyId) {
        // Mettre à jour le propertyId si le bail a été associé à un bien
        tenantIntakeLink = await prisma.intakeLink.update({
          where: { id: tenantIntakeLink.id },
          data: { propertyId: bail.propertyId },
        });
      }

      // Envoyer l'email au locataire avec le formulaire
      const baseUrl = process.env.NEXT_PUBLIC_URL || "http://localhost:3000";
      const tenantFormUrl = `${baseUrl}/intakes/${tenantIntakeLink.token}`;

      // Récupérer les informations de Person pour l'email
      const tenantPerson = await prisma.person.findFirst({
        where: { clientId: tenantId, isPrimary: true },
      });

      const firstName = tenantPerson?.firstName || "";
      const lastName = tenantPerson?.lastName || "";

      try {
        await triggerTenantFormEmail({
          to: tenantEmail,
          firstName: firstName,
          lastName: lastName,
          formUrl: tenantFormUrl,
        });
        await prisma.intakeLink.update({
          where: { id: tenantIntakeLink.id },
          data: { formEmailSentAt: new Date() },
        });
        console.log(`[handleOwnerTenantStep] Email envoyé au locataire: ${tenantEmail}`);
      } catch (error) {
        console.error("Erreur lors du déclenchement de l'email au locataire:", error);
        // On continue même si l'email échoue
      }
    } else {
      console.log(`[handleOwnerTenantStep] Email non envoyé - IntakeLink existe déjà et email inchangé pour: ${tenantEmail}`);
    }
  }

  return { success: true };
}

// Handler pour le step "documents" du formulaire owner
export async function handleOwnerDocumentsStep(
  intakeLink: any,
  payload: any,
  clientId: string,
) {
  await prisma.$transaction(async (tx) => {
    await handleDocumentsInTransaction(tx, payload, clientId, intakeLink);
  });

  return { success: true };
}

// Handler legacy pour compatibilité (sans stepId)
export async function handleOwnerLegacySave(
  intakeLink: any,
  payload: any,
  clientId: string,
) {
  // Utiliser la logique complète de l'ancienne fonction
  await validateOwnerEmails(intakeLink, payload, clientId);
  // Registre des entreprises : relu ici, hors transaction (appel réseau)
  const registry = payload.type === ClientType.PERSONNE_MORALE ? await entrepriseRegistryFields(payload.entreprise) : {};

  await prisma.$transaction(async (tx) => {
    const clientType = payload.type as ClientType;

    if (payload.type) {
      await tx.client.update({
        where: { id: clientId },
        data: { type: payload.type },
      });
    }

    if (clientType === ClientType.PERSONNE_PHYSIQUE) {
      await handleOwnerPersons(tx, intakeLink, payload, clientId);
    } else if (clientType === ClientType.PERSONNE_MORALE) {
      await handleOwnerEntreprise(tx, intakeLink, payload, clientId, registry);
    }

    await handleDocumentsInTransaction(tx, payload, clientId, intakeLink);
  });

  // Gérer Property, Bail et Tenant en dehors de la transaction principale
  // car ces fonctions créent leurs propres transactions
  if (payload.propertyLabel || payload.propertyFullAddress) {
    await handleOwnerPropertyStep(intakeLink, payload, clientId);
  }

  // Gérer Bail
  if (payload.bailType || payload.bailRentAmount) {
    await handleOwnerBailStep(intakeLink, payload, clientId);
  }

  // Gérer Tenant
  if (payload.tenantEmail) {
    await handleOwnerTenantStep(intakeLink, payload, clientId);
  }

  return { success: true };
}

// ============================================================================
// FONCTIONS HELPER POUR TENANT
// ============================================================================

/** Adresse connue du locataire à l'ouverture de son formulaire (celle de l'invitation), ou null. */
function tenantInvitationEmail(intakeLink: any): string | null {
  const client = intakeLink?.client;
  const email =
    client?.persons?.find((p: any) => p.isPrimary)?.email || client?.persons?.[0]?.email || client?.entreprise?.email || null;
  return email ? String(email).trim().toLowerCase() : null;
}

async function validateTenantEmails(intakeLink: any, payload: any, clientId: string) {
  const currentClient = intakeLink.client;
  const currentEmail =
    currentClient?.persons?.find((p: any) => p.isPrimary)?.email ||
    currentClient?.persons?.[0]?.email ||
    currentClient?.entreprise?.email ||
    null;

  if (payload.email && typeof payload.email === "string") {
    const emailToCheck = payload.email.trim().toLowerCase();

    if (!currentEmail || currentEmail.trim().toLowerCase() !== emailToCheck) {
      const [existingPersonWithEmail, existingEntrepriseWithEmail] = await Promise.all([
        prisma.person.findFirst({
          where: { email: emailToCheck },
          include: { client: { select: { id: true } } },
        }),
        prisma.entreprise.findFirst({
          where: { email: emailToCheck },
          include: { client: { select: { id: true } } },
        }),
      ]);

      const existingClientId =
        existingPersonWithEmail?.client?.id || existingEntrepriseWithEmail?.client?.id;

      if (existingClientId && existingClientId !== clientId) {
        throw new Error(
          "Cet email est déjà utilisé. Impossible d'utiliser cet email. Veuillez contacter le service client : /#contact"
        );
      }
    }
  }
}

async function handleTenantPersons(tx: any, intakeLink: any, payload: any, clientId: string) {
  const allPersons = payload.persons || [];
  if (allPersons.length === 0) return;

  // Traiter la personne primaire
  const primaryPersonData = allPersons[0];
  const existingPrimaryPerson = intakeLink.client?.persons?.find((p: any) => p.isPrimary);

  const primaryPersonDataToUpdate: any = {};
  if (primaryPersonData.firstName) primaryPersonDataToUpdate.firstName = primaryPersonData.firstName;
  if (primaryPersonData.lastName) primaryPersonDataToUpdate.lastName = primaryPersonData.lastName;
  if (primaryPersonData.profession) primaryPersonDataToUpdate.profession = primaryPersonData.profession;
  if (primaryPersonData.phone) primaryPersonDataToUpdate.phone = primaryPersonData.phone;
  if (primaryPersonData.email) primaryPersonDataToUpdate.email = primaryPersonData.email.trim().toLowerCase();
  if (primaryPersonData.fullAddress) primaryPersonDataToUpdate.fullAddress = primaryPersonData.fullAddress;
  if (primaryPersonData.nationality) primaryPersonDataToUpdate.nationality = primaryPersonData.nationality;
  if (primaryPersonData.familyStatus) primaryPersonDataToUpdate.familyStatus = primaryPersonData.familyStatus;
  if (primaryPersonData.matrimonialRegime) primaryPersonDataToUpdate.matrimonialRegime = primaryPersonData.matrimonialRegime;
  // Plus marié : le régime n'est pas conservé (m7).
  if (primaryPersonData.familyStatus && primaryPersonData.familyStatus !== "MARIE") primaryPersonDataToUpdate.matrimonialRegime = null;
  if (primaryPersonData.birthPlace) primaryPersonDataToUpdate.birthPlace = primaryPersonData.birthPlace;
  if (primaryPersonData.birthDate) primaryPersonDataToUpdate.birthDate = new Date(primaryPersonData.birthDate);

  if (existingPrimaryPerson) {
    await tx.person.update({
      where: { id: existingPrimaryPerson.id },
      data: primaryPersonDataToUpdate,
    });
  } else {
    await tx.person.create({
      data: {
        ...primaryPersonDataToUpdate,
        clientId,
        isPrimary: true,
      },
    });
  }

  // Traiter les personnes supplémentaires
  const additionalPersons = allPersons.slice(1);
  const existingNonPrimaryPersons = intakeLink.client?.persons?.filter((p: any) => !p.isPrimary) || [];
  const processedPersonIds: string[] = [];

  const personOperations = additionalPersons.map(async (personData: any) => {
    if (personData.email) {
      const emailNormalized = personData.email.trim().toLowerCase();
      const existingPersonByEmail = existingNonPrimaryPersons.find(
        (p: any) => p.email?.toLowerCase() === emailNormalized
      );

      if (existingPersonByEmail) {
        await tx.person.update({
          where: { id: existingPersonByEmail.id },
          data: {
            firstName: personData.firstName || null,
            lastName: personData.lastName || null,
            profession: personData.profession || null,
            phone: personData.phone || null,
            email: emailNormalized,
            fullAddress: personData.fullAddress || null,
            nationality: personData.nationality || null,
            familyStatus: personData.familyStatus || null,
            matrimonialRegime: regimeIfMarried(personData.familyStatus, personData.matrimonialRegime),
            birthPlace: personData.birthPlace || null,
            birthDate: personData.birthDate ? new Date(personData.birthDate) : null,
          },
        });
        return existingPersonByEmail.id;
      } else {
        const newPerson = await tx.person.create({
          data: {
            clientId,
            firstName: personData.firstName || null,
            lastName: personData.lastName || null,
            profession: personData.profession || null,
            phone: personData.phone || null,
            email: emailNormalized,
            fullAddress: personData.fullAddress || null,
            nationality: personData.nationality || null,
            familyStatus: personData.familyStatus || null,
            matrimonialRegime: regimeIfMarried(personData.familyStatus, personData.matrimonialRegime),
            birthPlace: personData.birthPlace || null,
            birthDate: personData.birthDate ? new Date(personData.birthDate) : null,
            isPrimary: false,
          },
        });
        return newPerson.id;
      }
    } else if (personData.firstName || personData.lastName) {
      const newPerson = await tx.person.create({
        data: {
          clientId,
          firstName: personData.firstName || null,
          lastName: personData.lastName || null,
          profession: personData.profession || null,
          phone: personData.phone || null,
          fullAddress: personData.fullAddress || null,
          nationality: personData.nationality || null,
          familyStatus: personData.familyStatus || null,
          matrimonialRegime: regimeIfMarried(personData.familyStatus, personData.matrimonialRegime),
          birthPlace: personData.birthPlace || null,
          birthDate: personData.birthDate ? new Date(personData.birthDate) : null,
          isPrimary: false,
        },
      });
      return newPerson.id;
    }
    return null;
  });

  const personIds = await Promise.all(personOperations);
  processedPersonIds.push(...personIds.filter(Boolean) as string[]);

  // Supprimer les personnes qui ne sont plus dans le payload
  const personsToDelete = existingNonPrimaryPersons.filter(
    (p: any) => !processedPersonIds.includes(p.id)
  );
  await Promise.all(
    personsToDelete.map((p: any) => tx.person.delete({ where: { id: p.id } }))
  );
}

async function handleTenantEntreprise(tx: any, intakeLink: any, payload: any, clientId: string, registry: object = {}) {
  const entrepriseData: any = {};
  if (payload.entreprise?.legalName) entrepriseData.legalName = payload.entreprise.legalName;
  if (payload.entreprise?.registration) entrepriseData.registration = payload.entreprise.registration;
  if (payload.entreprise?.phone) entrepriseData.phone = payload.entreprise.phone;
  if (payload.entreprise?.email) entrepriseData.email = payload.entreprise.email.trim().toLowerCase();
  if (payload.entreprise?.fullAddress) entrepriseData.fullAddress = payload.entreprise.fullAddress;
  if (payload.entreprise?.name) entrepriseData.name = payload.entreprise.name;
  // Bail commercial : représentant légal et immatriculation (la société n'a pas de nationalité en base)
  Object.assign(entrepriseData, entrepriseCommercialFields(payload.entreprise));
  Object.assign(entrepriseData, registry);

  const existingEntreprise = intakeLink.client?.entreprise;
  if (existingEntreprise) {
    await tx.entreprise.update({
      where: { id: existingEntreprise.id },
      data: entrepriseData,
    });
  } else {
    await tx.entreprise.create({
      data: {
        ...entrepriseData,
        clientId,
        legalName: payload.entreprise?.legalName || "",
        registration: payload.entreprise?.registration || "",
        name: payload.entreprise?.legalName || "",
        email: payload.entreprise?.email?.trim().toLowerCase() || "",
        phone: payload.entreprise?.phone || "",
        fullAddress: payload.entreprise?.fullAddress || "",
      },
    });
  }
}

// ============================================================================
// FONCTIONS HELPER POUR OWNER
// ============================================================================

async function validateOwnerEmails(intakeLink: any, payload: any, clientId: string) {
  const currentClient = intakeLink.client;
  const currentEmail =
    currentClient?.persons?.find((p: any) => p.isPrimary)?.email ||
    currentClient?.persons?.[0]?.email ||
    currentClient?.entreprise?.email ||
    null;

  if (payload.email && typeof payload.email === "string") {
    const emailToCheck = payload.email.trim().toLowerCase();

    if (!currentEmail || currentEmail.trim().toLowerCase() !== emailToCheck) {
      const [existingPersonWithEmail, existingEntrepriseWithEmail] = await Promise.all([
        prisma.person.findFirst({
          where: { email: emailToCheck },
          include: { client: { select: { id: true } } },
        }),
        prisma.entreprise.findFirst({
          where: { email: emailToCheck },
          include: { client: { select: { id: true } } },
        }),
      ]);

      const existingClientId =
        existingPersonWithEmail?.client?.id || existingEntrepriseWithEmail?.client?.id;

      if (existingClientId && existingClientId !== clientId) {
        throw new Error(
          "Cet email est déjà utilisé. Impossible d'utiliser cet email. Veuillez contacter le service client : /#contact"
        );
      }
    }
  }

  // Vérifier les emails des personnes supplémentaires
  if (payload.type === ClientType.PERSONNE_PHYSIQUE && Array.isArray(payload.persons)) {
    const primaryEmail = payload.email?.trim().toLowerCase();
    const emailSet = new Set<string>();

    for (let i = 0; i < payload.persons.length; i++) {
      const person = payload.persons[i];
      if (person?.email && typeof person.email === "string") {
        const personEmail = person.email.trim().toLowerCase();
        if (!personEmail) continue;

        if (emailSet.has(personEmail)) {
          throw new Error(
            `L'email ${personEmail} est utilisé plusieurs fois dans le formulaire. Chaque personne doit avoir un email unique.`
          );
        }
        emailSet.add(personEmail);
      }
    }

    const emailChecks = payload.persons
      .filter((person: any) => person?.email && typeof person.email === "string")
      .map((person: any) => {
        const personEmail = person.email.trim().toLowerCase();
        if (personEmail === primaryEmail) return null;
        return Promise.all([
          prisma.person.findFirst({
            where: { email: personEmail },
            include: { client: { select: { id: true } } },
          }),
          prisma.entreprise.findFirst({
            where: { email: personEmail },
            include: { client: { select: { id: true } } },
          }),
        ]).then(([existingPerson, existingEntreprise]) => ({
          email: personEmail,
          existingClientId: existingPerson?.client?.id || existingEntreprise?.client?.id,
        }));
      })
      .filter(Boolean);

    const emailCheckResults = await Promise.all(emailChecks);
    for (const result of emailCheckResults) {
      if (result && result.existingClientId && result.existingClientId !== clientId) {
        throw new Error(
          `L'email ${result.email} est déjà utilisé. Impossible d'utiliser cet email. Veuillez contacter le service client : /#contact`
        );
      }
    }
  }

  // Vérifier l'email de l'entreprise
  if (
    payload.type === ClientType.PERSONNE_MORALE &&
    payload.entreprise?.email &&
    typeof payload.entreprise.email === "string"
  ) {
    const entrepriseEmail = payload.entreprise.email.trim().toLowerCase();
    const primaryEmail = payload.email?.trim().toLowerCase();

    if (entrepriseEmail !== primaryEmail) {
      const [existingPersonWithEmail, existingEntrepriseWithEmail] = await Promise.all([
        prisma.person.findFirst({
          where: { email: entrepriseEmail },
          include: { client: { select: { id: true } } },
        }),
        prisma.entreprise.findFirst({
          where: { email: entrepriseEmail },
          include: { client: { select: { id: true } } },
        }),
      ]);

      const existingClientId =
        existingPersonWithEmail?.client?.id || existingEntrepriseWithEmail?.client?.id;

      if (existingClientId && existingClientId !== clientId) {
        throw new Error(
          `L'email ${entrepriseEmail} est déjà utilisé. Impossible d'utiliser cet email. Veuillez contacter le service client : /#contact`
        );
      }
    }
  }
}

async function validateTenantEmailForOwner(intakeLink: any, payload: any, clientId: string) {
  const tenantEmailToCheck = payload.tenantEmail.trim().toLowerCase();
  const ownerEmail = payload.email?.trim().toLowerCase();

  // Adresse mal formée : refusée avant tout enregistrement, donc avant toute invitation
  if (!z.string().email().safeParse(tenantEmailToCheck).success) {
    throw new Error("L'adresse e-mail du locataire n'est pas valide. Vérifiez-la, par exemple prenom.nom@exemple.fr.");
  }

  if (ownerEmail === tenantEmailToCheck) {
    throw new Error(
      "L'email du locataire ne peut pas être le même que l'email du propriétaire. Veuillez utiliser un email différent."
    );
  }

  if (payload.entreprise?.email && typeof payload.entreprise.email === "string") {
    const entrepriseEmail = payload.entreprise.email.trim().toLowerCase();
    if (entrepriseEmail === tenantEmailToCheck) {
      throw new Error(
        "L'email du locataire ne peut pas être le même que l'email de l'entreprise. Veuillez utiliser un email différent."
      );
    }
  }

  if (payload.type === ClientType.PERSONNE_PHYSIQUE && Array.isArray(payload.persons)) {
    for (const person of payload.persons) {
      if (person?.email && typeof person.email === "string") {
        const personEmail = person.email.trim().toLowerCase();
        if (personEmail === tenantEmailToCheck) {
          throw new Error(
            "L'email du locataire ne peut pas être le même que l'email d'une personne du propriétaire. Veuillez utiliser un email différent."
          );
        }
      }
    }
  }

  const [existingPersonTenant, existingEntrepriseTenant] = await Promise.all([
    prisma.person.findFirst({
      where: { email: tenantEmailToCheck },
      include: { client: { select: { id: true, profilType: true } } },
    }),
    prisma.entreprise.findFirst({
      where: { email: tenantEmailToCheck },
      include: { client: { select: { id: true, profilType: true } } },
    }),
  ]);

  const existingTenantClient = existingPersonTenant?.client || existingEntrepriseTenant?.client;

  if (existingTenantClient) {
    const isAlreadyPartyOfThisBail = intakeLink.bailId
      ? (await prisma.bail.count({
          where: {
            id: intakeLink.bailId,
            parties: { some: { id: existingTenantClient.id } },
          },
        })) > 0
      : false;

    if (!isAlreadyPartyOfThisBail) {
      throw new Error(
        "Cet email est déjà utilisé. Impossible d'utiliser cet email. Veuillez contacter le service client : /#contact"
      );
    }
  }
}

async function handleOwnerPersons(tx: any, intakeLink: any, payload: any, clientId: string) {
  // Même logique que handleTenantPersons
  await handleTenantPersons(tx, intakeLink, payload, clientId);
}

async function handleOwnerEntreprise(tx: any, intakeLink: any, payload: any, clientId: string, registry: object = {}) {
  // Même logique que handleTenantEntreprise
  await handleTenantEntreprise(tx, intakeLink, payload, clientId, registry);
}

