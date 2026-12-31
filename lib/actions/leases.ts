"use server";

import { guardAction } from "@/lib/utils/action-error";
import { prisma } from "@/lib/prisma";
import { syncBailCommissionSafely } from "@/lib/affiliation/commissions";
import { requireAuth, requireRole, requireProprietaireAuth, requireStaff, requireClientAccess, STAFF_ROLES } from "@/lib/auth-helpers";
import { createLeaseSchema, updateLeaseSchema, transitionLeaseSchema } from "@/lib/zod/lease";
import { revalidatePath } from "next/cache";
import { BailAuditEventType, BailFamille, BailType, BailStatus, ProfilType, NotificationType, ClientType, Role, CompletionStatus, EnergyClass, Prisma } from "@prisma/client";
import { createNotificationForAllUsers } from "@/lib/utils/notifications";
import { DeletionBlockedError, createDeletionError } from "@/lib/types/deletion-errors";
import { z } from "zod";
import { triggerTenantFormEmail } from "@/lib/inngest/helpers";
import { assessRentRules } from "@/lib/rent-rules";
import { assessRentCap, requiresOccupancyDeclaration } from "@/lib/rent-cap";
import { getBailDocumentRules } from "@/lib/utils/required-fields";
import { dossierFeeCents } from "@/lib/utils/dossier-fee";
import { rentRulesFromForm, rentRulesToForm, type RentRulesFormValues } from "@/lib/utils/rent-draft";
import { createBailAuditLog, getActorName, getClientDisplayName } from "@/lib/actions/bail-audit-log";
import { readAgreementSnapshot, settleTenantAgreement } from "@/lib/bail/tenant-agreement";
import { attachPaymentToBail, verifyFeePayment } from "@/lib/payments/dossier-payment";
import { HISTORICAL_PAYMENT_SELECT, PAID_WHERE, UNPAID_WHERE, isBailPaid, paymentKind } from "@/lib/payments/paid";
import { DATES_REQUIRED_WITH_TENANT, PAYMENT_DAY_INVALID, assertEffectiveDate, assertPaymentDay, effectiveDateGiven, missingTenantDates } from "@/lib/bail/dates";
import { computeBailEndDate } from "@/lib/utils/bail-duration";
import { newBailAvailability, newBailBlockedMessage } from "@/lib/utils/bail-availability";
import { SENT_DOCUMENTS } from "@/lib/complements/sent";
import { changeBailStatus, statusConflictMessage } from "@/lib/bail/change-status";

/**
 * Réponses du contrôle du loyer à enregistrer sur le bail (espace client), avec le complément de
 * loyer chiffré par le moteur. Le formulaire bloque avant le paiement ; pour un propriétaire
 * (enforce), le serveur refuse aussi un loyer au-dessus du maximum ou des réponses manquantes,
 * comme le formulaire propriétaire (lien d'intake).
 */
async function rentRulesColumns(
  propertyId: string,
  bail: { rentAmount: number; bailType: string; effectiveDate: Date | null },
  rentRules: Record<string, unknown> | undefined,
  dpeClass: string | undefined,
  enforce = false,
) {
  if (!rentRules && !enforce) return {};
  const answers = rentRulesFromForm((rentRules ?? {}) as Partial<RentRulesFormValues>);
  const property = await prisma.property.findUnique({ where: { id: propertyId } });
  if (!property || !bail.rentAmount) return { ...answers, rentSupplementAmount: null };
  const check = await assessRentRules({
    property: { ...property, dpeClass: property.dpeClass ?? dpeClass ?? null },
    bail: { ...bail, bailFamily: BailFamille.HABITATION, rentCapExemption: null, ...answers },
  });
  if (enforce && check.ownerBlocking) {
    const over = check.overBy !== null && check.overBy > 0 && check.maxRent !== null;
    const supplementPossible = check.supplement.needed && !check.supplement.forbidden && check.relocation.status !== "over";
    throw new Error(
      over && !supplementPossible
        ? `Le loyer dépasse le maximum autorisé de ${check.maxRent!.toLocaleString("fr-FR")} € hors charges : baissez-le pour continuer.`
        : supplementPossible
          ? "Le loyer dépasse le plafond de la ville : décrivez les atouts du logement ou baissez le loyer."
          : "Répondez aux questions sur le loyer avant de continuer.",
    );
  }
  if (!rentRules) return {};
  return {
    ...answers,
    // Loyer sous le plafond : pas de complément, l'ancien motif est retiré.
    rentSupplementReason: check.supplement.needed ? answers.rentSupplementReason : null,
    rentSupplementAmount: check.supplement.accepted ? check.supplement.amount : null,
    rentSupplementAt: check.supplement.accepted ? new Date() : null,
    rentSupplementByName: check.supplement.accepted ? "Propriétaire (espace client)" : null,
  };
}

/**
 * Paiement des frais de dossier (espace client) : vérifié auprès de Stripe avant de marquer le bail
 * payé. Réglé, du bon montant, dans la bonne devise, créé pour cet utilisateur, et pas déjà utilisé pour
 * un autre bail. Le rattachement au bail (attachPaymentToBail) se fait ensuite dans la transaction qui
 * crée le bail : un même paiement ne peut pas servir deux fois, même avec deux requêtes simultanées.
 */
async function assertBailPayment(paymentIntentId: string, userId: string, draftBailId?: string) {
  const paymentIntent = await verifyFeePayment(paymentIntentId, { amountCents: dossierFeeCents("HABITATION"), userId });
  const used = await prisma.bail.findFirst({
    where: { stripePaymentIntentId: paymentIntentId, ...(draftBailId ? { NOT: { id: draftBailId } } : {}) },
    select: { id: true },
  });
  if (used) throw new Error("Ce paiement a déjà été utilisé.");
  return paymentIntent;
}

/** Classe DPE saisie par le propriétaire pour un bien qui n'en avait pas (jamais écrasée). */
async function fillPropertyDpe(propertyId: string, dpeClass: string | undefined) {
  if (!dpeClass) return;
  await prisma.property.updateMany({ where: { id: propertyId, dpeClass: null }, data: { dpeClass: dpeClass as EnergyClass } });
}

/** Bail en cours sur le bien : le propriétaire ne peut pas en préparer un autre (erreur explicite sinon). */
async function assertNewBailAllowed(propertyId: string, excludeBailId?: string | null) {
  const bails = await prisma.bail.findMany({
    where: { propertyId },
    select: { id: true, status: true, paidAt: true, endDate: true, effectiveDate: true, bailType: true },
  });
  const message = newBailBlockedMessage(newBailAvailability(bails, { excludeBailId }));
  if (message) throw new Error(message);
}

export async function createLease(data: unknown, paymentIntentId?: string, draftBailId?: string) {
  return guardAction(() => createLeaseUnguarded(data, paymentIntentId, draftBailId));
}

async function createLeaseUnguarded(data: unknown, paymentIntentId?: string, draftBailId?: string) {
  const user = await requireAuth();
  const validated = createLeaseSchema.parse(data);
  // Seuls l'équipe et les propriétaires créent un bail.
  if (!STAFF_ROLES.includes(user.role)) await requireProprietaireAuth();
  // Date de prise d'effet à l'année fausse refusée, avant tout autre effet (une date passée est acceptée).
  const draft = draftBailId
    ? await prisma.bail.findUnique({ where: { id: draftBailId }, select: { effectiveDate: true, paymentDay: true } })
    : undefined;
  assertEffectiveDate(validated.effectiveDate, draft === undefined ? undefined : draft?.effectiveDate ?? null);
  assertPaymentDay(validated.paymentDay, draft?.paymentDay ?? null);
  const paidIntent = paymentIntentId ? await assertBailPayment(paymentIntentId, user.id, draftBailId) : null;

  // Récupérer le propriétaire du bien
  const property = await prisma.property.findUnique({
    where: { id: validated.propertyId },
    include: { owner: true },
  });

  if (!property) {
    throw new Error("Bien introuvable");
  }

  // Si l'utilisateur est un client, vérifier qu'il est propriétaire du bien
  if (user.role === Role.UTILISATEUR) {
    const { client } = await requireProprietaireAuth();
    if (property.ownerId !== client.id) {
      throw new Error("Vous ne pouvez créer des baux que pour vos propres biens");
    }
    // Vérifier le statut de completion
    if (client.completionStatus !== CompletionStatus.PENDING_CHECK && 
        client.completionStatus !== CompletionStatus.COMPLETED) {
      throw new Error("Vous devez compléter vos informations personnelles et les soumettre à vérification avant de pouvoir créer un bail");
    }
    await assertNewBailAllowed(property.id, draftBailId);
  }

  // Vérifier que le locataire existe (optionnel)
  const tenant = validated.tenantId
    ? await prisma.client.findUnique({
        where: { id: validated.tenantId },
        include: {
          persons: { where: { isPrimary: true }, take: 1 },
          entreprise: true,
        },
      })
    : null;

  if (validated.tenantId && !tenant) {
    throw new Error("Locataire introuvable");
  }
  // Le locataire choisi doit être un client locataire (pas le dossier d'un autre propriétaire).
  if (tenant && tenant.profilType !== ProfilType.LOCATAIRE) {
    throw new Error("Locataire introuvable");
  }

  // Contrôle du loyer (plafond de l'arrêté, relocation en zone tendue) : vérifié avant le paiement
  // dans le formulaire ; ici, les réponses sont enregistrées et la fiche admin bloque l'envoi au
  // notaire si le loyer ne respecte pas les règles.
  if (user.role === Role.UTILISATEUR) await fillPropertyDpe(property.id, validated.dpeClass);
  const rentRulesData = await rentRulesColumns(
    validated.propertyId,
    { rentAmount: validated.rentAmount, bailType: validated.bailType, effectiveDate: validated.effectiveDate },
    validated.rentRules,
    validated.dpeClass,
    user.role === Role.UTILISATEUR,
  );

  // Mapper leaseType vers bailFamily
  const bailFamilyMap: Record<string, BailFamille> = {
    HABITATION: BailFamille.HABITATION,
    COMMERCIAL: BailFamille.COMMERCIAL,
  };

  const bailInclude = {
    property: { include: { owner: true } },
    parties: true,
  };

  let bail: any;

  // Statut déterminé server-side selon la présence du locataire
  const finalStatus: BailStatus = validated.tenantId
    ? BailStatus.AWAITING_TENANT_FORM
    : BailStatus.AWAITING_TENANT;
  const actorName = getActorName(user);
  const tenantName = getClientDisplayName(tenant);

  if (draftBailId) {
    const existing = await prisma.bail.findUnique({
      where: { id: draftBailId },
      include: { property: { select: { ownerId: true } } },
    });
    if (!existing || existing.property.ownerId !== property.ownerId || existing.paidAt !== null) {
      throw new Error('Brouillon introuvable ou déjà finalisé');
    }
    bail = await prisma.$transaction(async (tx) => {
      const updatedBail = await tx.bail.update({
        where: { id: draftBailId },
        data: {
          bailType: (validated.bailType as BailType) || BailType.BAIL_NU_3_ANS,
          bailFamily: bailFamilyMap[validated.leaseType] || BailFamille.HABITATION,
          status: finalStatus,
          rentAmount: validated.rentAmount,
          monthlyCharges: validated.monthlyCharges,
          securityDeposit: validated.securityDeposit,
          effectiveDate: validated.effectiveDate,
          // Date de fin : celle calculée par l'écran, sinon recalculée (type de bail + date de début) ; aucune sans date de début.
          endDate: validated.effectiveDate ? validated.endDate || computeBailEndDate(validated.effectiveDate, validated.bailType) : null,
          paymentDay: validated.paymentDay || null,
          notaryFeesShared: validated.notaryFeesShared ? validated.notaryFeesShared === "yes" : null,
          ...rentRulesData,
          parties: { set: validated.tenantId ? [{ id: property.ownerId }, { id: validated.tenantId }] : [{ id: property.ownerId }] },
          updatedById: user.id,
        },
        include: bailInclude,
      });

      await createBailAuditLog({
        bailId: updatedBail.id,
        eventType: BailAuditEventType.BAIL_CREATED,
        actorId: user.id,
        actorName,
        createdAt: updatedBail.createdAt,
      }, tx);

      // Paiement rattaché à ce bail et bail marqué payé, une seule fois (avec sa ligne d'historique).
      if (paidIntent) {
        await attachPaymentToBail(tx, { intent: paidIntent, bailId: updatedBail.id, link: { userId: user.id }, actor: { id: user.id, name: actorName } });
      }

      if (validated.tenantId) {
        await createBailAuditLog({
          bailId: updatedBail.id,
          eventType: BailAuditEventType.TENANT_ADDED,
          actorId: user.id,
          actorName,
          tenantId: validated.tenantId,
          tenantName,
        }, tx);
      }

      return paidIntent ? tx.bail.findUniqueOrThrow({ where: { id: updatedBail.id }, include: bailInclude }) : updatedBail;
    });
  } else {
    bail = await prisma.$transaction(async (tx) => {
      const createdBail = await tx.bail.create({
        data: {
          bailType: (validated.bailType as BailType) || BailType.BAIL_NU_3_ANS,
          bailFamily: bailFamilyMap[validated.leaseType] || BailFamille.HABITATION,
          status: finalStatus,
          rentAmount: validated.rentAmount,
          monthlyCharges: validated.monthlyCharges,
          securityDeposit: validated.securityDeposit,
          effectiveDate: validated.effectiveDate,
          // Date de fin : celle calculée par l'écran, sinon recalculée (type de bail + date de début) ; aucune sans date de début.
          endDate: validated.effectiveDate ? validated.endDate || computeBailEndDate(validated.effectiveDate, validated.bailType) : null,
          paymentDay: validated.paymentDay || null,
          notaryFeesShared: validated.notaryFeesShared ? validated.notaryFeesShared === "yes" : null,
          ...rentRulesData,
          propertyId: validated.propertyId,
          parties: { connect: validated.tenantId ? [{ id: property.ownerId }, { id: validated.tenantId }] : [{ id: property.ownerId }] },
          createdById: user.id,
        },
        include: bailInclude,
      });

      await createBailAuditLog({
        bailId: createdBail.id,
        eventType: BailAuditEventType.BAIL_CREATED,
        actorId: user.id,
        actorName,
        createdAt: createdBail.createdAt,
      }, tx);

      if (paidIntent) {
        await attachPaymentToBail(tx, { intent: paidIntent, bailId: createdBail.id, link: { userId: user.id }, actor: { id: user.id, name: actorName } });
      }

      if (validated.tenantId) {
        await createBailAuditLog({
          bailId: createdBail.id,
          eventType: BailAuditEventType.TENANT_ADDED,
          actorId: user.id,
          actorName,
          tenantId: validated.tenantId,
          tenantName,
        }, tx);
      }

      return paidIntent ? tx.bail.findUniqueOrThrow({ where: { id: createdBail.id }, include: bailInclude }) : createdBail;
    });
  }

  // Créer une notification pour tous les utilisateurs (sauf celui qui a créé le bail)
  await createNotificationForAllUsers(
    NotificationType.BAIL_CREATED,
    "BAIL",
    bail.id,
    user.id
  );

  // Bail saisi déjà signé : la commission du professionnel qui a amené le propriétaire est comptée tout de suite.
  if (bail.status === BailStatus.SIGNED) await syncBailCommissionSafely(bail.id);

  // Créer un IntakeLink pour le locataire et envoyer l'email
  const tenantParty = bail.parties.find((party: any) => party.profilType === ProfilType.LOCATAIRE);
  if (tenantParty) {
    // Vérifier si un IntakeLink existe déjà pour ce locataire et ce bail
    let tenantIntakeLink = await prisma.intakeLink.findFirst({
      where: {
        clientId: tenantParty.id,
        bailId: bail.id,
        target: "TENANT",
      },
    });

    if (!tenantIntakeLink) {
      // Créer un nouvel IntakeLink
      tenantIntakeLink = await prisma.intakeLink.create({
        data: {
          target: "TENANT",
          clientId: tenantParty.id,
          propertyId: validated.propertyId,
          bailId: bail.id,
          createdById: user.id,
        },
      });
    }

    // Récupérer l'email du locataire
    const tenantPerson = await prisma.person.findFirst({
      where: { clientId: tenantParty.id, isPrimary: true },
    });
    const tenantEmail = tenantPerson?.email;

    if (tenantEmail) {
      // Déclencher l'envoi d'email au locataire avec le formulaire via Inngest (asynchrone, ne bloque pas le rendu)
      const baseUrl = process.env.NEXT_PUBLIC_URL || "http://localhost:3000";
      const tenantFormUrl = `${baseUrl}/intakes/${tenantIntakeLink.token}`;

      try {
        await triggerTenantFormEmail({
          to: tenantEmail,
          firstName: tenantPerson?.firstName || "",
          lastName: tenantPerson?.lastName || "",
          formUrl: tenantFormUrl,
        });
      } catch (error) {
        console.error("Erreur lors du déclenchement de l'email au locataire:", error);
        // On continue même si l'email échoue
      }
    }
  }

  revalidatePath("/interface/baux");
  return bail;
}

export async function updateLease(data: unknown) {
  const user = await requireStaff();
  const validated = updateLeaseSchema.parse(data);
  const { id, tenantId, leaseType, bailType: validatedBailType, ...updateData } = validated;
  // bailType est géré séparément car il n'est pas dans updateData spread

  // Récupérer le bail pour obtenir le propertyId
  const bail = await prisma.bail.findUnique({
    where: { id },
    include: { property: true },
  });

  if (!bail) {
    throw new Error("Bail introuvable");
  }
  if (updateData.effectiveDate) assertEffectiveDate(updateData.effectiveDate, bail.effectiveDate);
  assertPaymentDay(updateData.paymentDay, bail.paymentDay);

  const propertyId = updateData.propertyId || bail.propertyId;

  // Plafond de loyer : contrôlé par le moteur commun (lib/rent-rules), affiché sur la fiche du dossier et
  // bloquant à l'envoi au notaire. L'ancien contrôle (table RentControl, jamais alimentée) est retiré : il ne
  // vérifiait rien et laissait croire à une conformité.

  const updatePayload: any = {
    updatedById: user.id,
  };

  if (updateData.rentAmount !== undefined) {
    updatePayload.rentAmount = updateData.rentAmount;
  }
  if (updateData.monthlyCharges !== undefined) {
    updatePayload.monthlyCharges = updateData.monthlyCharges;
  }
  if (updateData.securityDeposit !== undefined) {
    updatePayload.securityDeposit = updateData.securityDeposit;
  }
  if (updateData.effectiveDate !== undefined) {
    updatePayload.effectiveDate = updateData.effectiveDate;
  }
  if (updateData.endDate !== undefined) {
    updatePayload.endDate = updateData.endDate || null;
  }
  if (updateData.paymentDay !== undefined) {
    updatePayload.paymentDay = updateData.paymentDay || null;
  }
  // Le statut n'est pas écrit ici : il passe par changeBailStatus, dans la même transaction (plus bas).
  if (leaseType) {
    const bailFamilyMap: Record<string, BailFamille> = {
      HABITATION: BailFamille.HABITATION,
      COMMERCIAL: BailFamille.COMMERCIAL,
    };
    updatePayload.bailFamily = bailFamilyMap[leaseType] || BailFamille.HABITATION;
  }
  if (validatedBailType) {
    updatePayload.bailType = validatedBailType as BailType;
  }
  if (updateData.propertyId) {
    updatePayload.propertyId = updateData.propertyId;
  }

  // Si tenantId est fourni, mettre à jour les parties
  if (tenantId) {
    const existingBailWithParties = await prisma.bail.findUnique({
      where: { id },
      include: { property: true, parties: true },
    });

    if (existingBailWithParties) {
      const owner = existingBailWithParties.parties.find((p) => p.profilType === ProfilType.PROPRIETAIRE);
      if (owner) {
        updatePayload.parties = {
          set: [
            { id: owner.id }, // Propriétaire
            { id: tenantId }, // Locataire
          ],
        };
      }
    }
  }

  // Récupérer l'ancien statut avant la mise à jour
  const oldBail = await prisma.bail.findUnique({ where: { id } });
  const oldStatus = oldBail?.status;
  const newStatus = (updateData.status as BailStatus | undefined) ?? oldStatus;

  const updatedBail = await prisma.$transaction(async (tx) => {
    const agreement = await readAgreementSnapshot(tx, id);
    const bail = await tx.bail.update({
      where: { id },
      data: updatePayload,
      include: {
        property: { include: { owner: true } },
        parties: true,
      },
    });
    // Conditions confirmées par le locataire modifiées, ou locataire remplacé : accord archivé, à redemander.
    await settleTenantAgreement(tx, id, agreement, { id: user.id, name: getActorName(user) });

    if (oldStatus && newStatus && oldStatus !== newStatus) {
      const change = await changeBailStatus({ bailId: id, from: oldStatus, to: newStatus, actor: user }, tx);
      if (change.outcome === "conflict") throw new Error(statusConflictMessage(change.current));
      if (change.outcome === "changed") return { ...bail, status: newStatus };
    }

    return bail;
  });

  // Pas de notification pour les modifications via l'interface

  revalidatePath("/interface/baux");
  revalidatePath(`/interface/baux/${id}`);
  return updatedBail;
}

const changeLeaseStatusSchema = z.object({
  id: z.string().min(1),
  from: z.nativeEnum(BailStatus),
  to: z.nativeEnum(BailStatus),
});

/**
 * Menu de statut de la fiche du bail. `from` est le statut affiché à l'écran : si le dossier a changé entre-temps
 * (le notaire a avancé, un collègue l'a déjà fait), rien n'est écrasé et la personne le lit.
 */
export async function changeLeaseStatus(data: unknown) {
  return guardAction(async () => {
    const user = await requireStaff();
    const { id, from, to } = changeLeaseStatusSchema.parse(data);
    const change = await changeBailStatus({ bailId: id, from, to, actor: user, data: { updatedById: user.id } });
    if (change.outcome === "missing") throw new Error("Bail introuvable");
    if (change.outcome === "conflict") throw new Error(statusConflictMessage(change.current));
    revalidatePath("/interface/baux");
    revalidatePath(`/interface/baux/${id}`);
    return { status: to, changed: change.outcome === "changed" };
  });
}

export async function transitionLease(data: unknown) {
  const validated = transitionLeaseSchema.parse(data);
  const { id, nextStatus } = validated;

  // Garde des rôles selon la transition
  if (nextStatus === "READY_FOR_NOTARY") {
    await requireRole(["ADMINISTRATEUR", "OPERATEUR", "REVIEWER"]);
  } else if (nextStatus === "SIGNED") {
    await requireRole(["ADMINISTRATEUR", "NOTAIRE"]);
  } else if (nextStatus === "TERMINATED") {
    await requireRole(["ADMINISTRATEUR", "NOTAIRE", "OPERATEUR"]);
  } else {
    await requireAuth();
  }

  const user = await requireAuth();

  // Une ligne d'historique seulement si le statut change vraiment ; un changement fait par un autre entre-temps
  // n'est pas écrasé.
  const change = await changeBailStatus({ bailId: id, to: nextStatus as BailStatus, actor: user, data: { updatedById: user.id } });
  if (change.outcome === "missing") throw new Error("Bail introuvable");
  if (change.outcome === "conflict") throw new Error(statusConflictMessage(change.current));

  const bail = await prisma.bail.findUniqueOrThrow({
    where: { id },
    include: {
      property: { include: { owner: true } },
      parties: true,
    },
  });

  // Pas de notification pour les modifications via l'interface

  revalidatePath("/interface/baux");
  revalidatePath(`/interface/baux/${id}`);
  return bail;
}

export async function deleteLease(id: string): Promise<{ success: true } | { success: false; error: string; blockingEntities?: Array<{ id: string; name: string; type: "CLIENT" | "BAIL" | "PROPERTY"; link: string }> }> {
  const user = await requireStaff();
  
  // Récupérer le bail avec toutes ses relations
  const bail = await prisma.bail.findUnique({ 
    where: { id },
    include: { 
      property: {
        include: {
          owner: {
            include: {
              persons: {
                orderBy: { isPrimary: 'desc' },
              },
              entreprise: true,
            },
          },
        },
      },
      parties: {
        include: {
          persons: {
            orderBy: { isPrimary: 'desc' },
          },
          entreprise: true,
        },
      },
      documents: {
        select: {
          id: true,
          fileKey: true,
        },
      },
      intakes: {
        select: {
          id: true,
        },
      },
      messages: {
        include: {
          document: {
            select: {
              id: true,
              fileKey: true,
            },
          },
        },
      },
    },
  });

  if (!bail) {
    return { success: false, error: "Bail introuvable" };
  }

  // Helper pour obtenir le nom d'un client
  const getClientName = (client: any): string => {
    if (client.type === ClientType.PERSONNE_PHYSIQUE) {
      const primaryPerson = client.persons?.find((p: any) => p.isPrimary) || client.persons?.[0];
      if (primaryPerson) {
        const name = `${primaryPerson.firstName || ""} ${primaryPerson.lastName || ""}`.trim();
        return name || primaryPerson.email || "Client";
      }
      return client.email || "Client";
    }
    // PERSONNE_MORALE
    if (client.entreprise) {
      return client.entreprise.legalName || client.entreprise.name || client.entreprise.email || "Client";
    }
    return client.legalName || client.email || "Client";
  };

  // La suppression du bail déconnecte automatiquement les parties (relation many-to-many)
  // Le locataire reste dans le système, seul le lien avec le bail est supprimé
  // Collecter tous les documents (bail + messages)
  const allDocumentFileKeys: string[] = [];
  
  // Documents du bail
  allDocumentFileKeys.push(...bail.documents.map(doc => doc.fileKey));
  
  // Documents des messages
  for (const message of bail.messages || []) {
    if (message.document) {
      allDocumentFileKeys.push(message.document.fileKey);
    }
  }

  // Supprimer tous les fichiers AWS S3
  if (allDocumentFileKeys.length > 0) {
    const { deleteBlobFiles } = await import("@/lib/document-storage");
    await deleteBlobFiles(allDocumentFileKeys);
  }

  // Supprimer les documents du bail et des messages
  const { deleteDocumentsFromDB } = await import("@/lib/document-storage");
  await deleteDocumentsFromDB({ bailId: id });

  // Supprimer les messages du bail (les documents associés sont déjà supprimés)
  await prisma.bailMessage.deleteMany({
    where: { bailId: id },
  });

  // Remettre l'IntakeLink du propriétaire en PENDING s'il était en SUBMITTED
  if (bail.property?.owner) {
    const ownerIntakeLink = await prisma.intakeLink.findFirst({
      where: {
        clientId: bail.property.owner.id,
        bailId: id,
        target: "OWNER",
        status: "SUBMITTED",
      },
    });

    if (ownerIntakeLink) {
      await prisma.intakeLink.update({
        where: { id: ownerIntakeLink.id },
        data: {
          status: "PENDING",
          submittedAt: null,
          bailId: null, // Découpler du bail supprimé
        },
      });
    }
  }

  // Supprimer les autres intakeLinks en relation avec le bail (sauf celui du propriétaire qu'on vient de mettre à jour)
  await prisma.intakeLink.deleteMany({
    where: { bailId: id },
  });

  // Adresse lue avant la suppression : la notification dit quel dossier a disparu.
  const deletedProperty = await prisma.bail.findUnique({ where: { id }, select: { property: { select: { label: true, fullAddress: true } } } });

  // Supprimer le bail
  await prisma.bail.delete({ where: { id } });
  
  // Créer une notification pour tous les utilisateurs (sauf celui qui a supprimé le bail)
  await createNotificationForAllUsers(
    NotificationType.BAIL_DELETED,
    "BAIL",
    id,
    user.id,
    { propertyLabel: deletedProperty?.property?.fullAddress || deletedProperty?.property?.label || null, deleted: true }
  );
  
  revalidatePath("/interface/baux");
  return { success: true };
}

export async function getLease(id: string) {
  await requireStaff();
  return prisma.bail.findUnique({
    where: { id },
    include: {
      property: {
        include: {
          owner: {
            include: {
              persons: {
                orderBy: { isPrimary: 'desc' },
                include: {
                  documents: { where: SENT_DOCUMENTS, orderBy: { createdAt: "desc" } },
                },
              },
              entreprise: {
                include: {
                  documents: { where: SENT_DOCUMENTS, orderBy: { createdAt: "desc" } },
                },
              },
            },
          },
        },
      },
      parties: {
        include: {
          persons: {
            orderBy: { isPrimary: 'desc' },
            include: {
              documents: { where: SENT_DOCUMENTS, orderBy: { createdAt: "desc" } },
            },
          },
          entreprise: {
            include: {
              documents: { where: SENT_DOCUMENTS, orderBy: { createdAt: "desc" } },
            },
          },
        },
      },
      commercialTerms: true,
      // Ancien paiement à vérifier ou confirmé à la main par l'équipe
      historicalPayment: true,
      createdBy: { select: { id: true, name: true, email: true } },
      updatedBy: { select: { id: true, name: true, email: true } },
      documents: { where: SENT_DOCUMENTS },
    },
  });
}

/** Filtre « Notaire » de la liste : « none » = non assigné, sinon l'id du notaire. */
/** Lettres accentuées et leur équivalent sans accent (même longueur : translate() remplace lettre par lettre). */
const ACCENTED = "àáâãäåçèéêëìíîïñòóôõöùúûüýÿ";
const PLAIN = "aaaaaaceeeeiiiinooooouuuuyy";

/** Texte en minuscules sans accents, comme la colonne comparée côté base. */
function normalizeSearch(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Recherche de la liste des dossiers : chaque mot saisi doit se retrouver dans l'adresse ou le libellé du
 * bien, ou dans le prénom, le nom, l'e-mail ou la société d'une des parties. Majuscules et accents ignorés :
 * « johan massin », « Massin Johan » et « Géraldine » / « Geraldine » trouvent le même dossier.
 */
async function bailSearchWhere(search: string): Promise<Prisma.BailWhereInput> {
  const words = normalizeSearch(search).split(/\s+/).filter(Boolean).slice(0, 8);
  if (words.length === 0) return {};
  const norm = (column: Prisma.Sql) => Prisma.sql`translate(lower(coalesce(${column}, '')), ${ACCENTED}, ${PLAIN})`;
  const conditions = words.map((word) => {
    const like = `%${word.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
    return Prisma.sql`(
      ${norm(Prisma.sql`pr."fullAddress"`)} LIKE ${like}
      OR ${norm(Prisma.sql`pr."label"`)} LIKE ${like}
      OR EXISTS (
        SELECT 1 FROM "_BailClients" bc
        LEFT JOIN "Person" p ON p."clientId" = bc."B"
        LEFT JOIN "Entreprise" e ON e."clientId" = bc."B"
        WHERE bc."A" = b."id" AND (
          ${norm(Prisma.sql`p."firstName"`)} LIKE ${like}
          OR ${norm(Prisma.sql`p."lastName"`)} LIKE ${like}
          OR ${norm(Prisma.sql`p."email"`)} LIKE ${like}
          OR ${norm(Prisma.sql`e."legalName"`)} LIKE ${like}
          OR ${norm(Prisma.sql`e."name"`)} LIKE ${like}
          OR ${norm(Prisma.sql`e."email"`)} LIKE ${like}
        )
      )
    )`;
  });
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT b."id" FROM "Bail" b
    LEFT JOIN "Property" pr ON pr."id" = b."propertyId"
    WHERE ${Prisma.join(conditions, " AND ")}
  `;
  return { id: { in: rows.map((row) => row.id) } };
}

function notaireWhere(notaire?: string) {
  if (!notaire) return {};
  if (notaire === "none") return { dossierAssignments: { none: {} } };
  return { dossierAssignments: { some: { notaireId: notaire } } };
}

/** Filtre « Type de bail » de la liste : habitation ou commercial. */
function familyWhere(family?: string) {
  if (family === BailFamille.HABITATION || family === BailFamille.COMMERCIAL) return { bailFamily: family };
  return {};
}

/** Filtre « Amené par » : « tous » = venus d'un professionnel affilié, sinon l'id du professionnel. */
function affiliateWhere(affiliate?: string) {
  if (!affiliate) return {};
  return { property: { is: { owner: { is: { referral: affiliate === "tous" ? { isNot: null } : { is: { affiliateId: affiliate } } } } } } };
}

export async function getLeases(params: {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string | string[];
  propertyId?: string;
  tenantId?: string;
  payment?: "paid" | "unpaid";
  sort?: "recent" | "attente";
  notaire?: string;
  family?: string;
  affiliate?: string;
}) {
  await requireStaff();

  const where: any = { ...notaireWhere(params.notaire), ...familyWhere(params.family), ...affiliateWhere(params.affiliate) };

  if (params.status) {
    // Gérer plusieurs statuts (tableau ou chaîne séparée par des virgules)
    const statuses = Array.isArray(params.status) 
      ? params.status 
      : params.status.split(",").filter(Boolean);
    
    if (statuses.length > 0) {
      where.status = statuses.length === 1 
        ? (statuses[0] as BailStatus)
        : { in: statuses as BailStatus[] };
    }
  }

  if (params.propertyId) {
    where.propertyId = params.propertyId;
  }

  if (params.tenantId) {
    where.parties = {
      some: { id: params.tenantId },
    };
  }

  // « Payé » = confirmé par Stripe, ou ancien paiement confirmé à la main par l'équipe (règle commune).
  if (params.payment === "paid") {
    where.AND = [...(where.AND ?? []), PAID_WHERE];
  } else if (params.payment === "unpaid") {
    where.AND = [...(where.AND ?? []), UNPAID_WHERE];
  }

  if (params.search) {
    where.AND = [...(where.AND ?? []), await bailSearchWhere(params.search)];
  }

  const page = params.page || 1;
  const pageSize = params.pageSize || 10;

  const [data, total] = await Promise.all([
    prisma.bail.findMany({
      where,
      include: {
        property: { 
          include: { 
            owner: {
              include: {
                persons: {
                  orderBy: { isPrimary: 'desc' },
                },
                entreprise: true,
                // Professionnel affilié qui a amené ce propriétaire
                referral: { select: { affiliate: { select: { id: true, company: true } } } },
              },
            },
          },
        },
        parties: {
          include: {
            persons: {
              orderBy: { isPrimary: 'desc' },
            },
            entreprise: true,
          },
        },
        dossierAssignments: {
          include: {
            notaire: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
            // Demandes du notaire encore en attente (prochaine action)
            _count: { select: { requests: { where: { status: "PENDING" } } } },
          },
        },
        // Dernière activité du dossier (calcul de l'attente)
        auditLogs: {
          select: { createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        // Ancien paiement confirmé à la main (pastille « Payés » sans date Stripe)
        historicalPayment: HISTORICAL_PAYMENT_SELECT,
      },
      skip: (page - 1) * pageSize,
      take: pageSize,
      // « attente » : les dossiers sans évolution depuis le plus longtemps d'abord
      orderBy: params.sort === "attente" ? { updatedAt: "asc" } : { createdAt: "desc" },
    }),
    prisma.bail.count({ where }),
  ]);

  // Sérialiser les données pour éviter les problèmes de sérialisation.
  // « paid » : état de paiement selon la règle commune (sert à la pastille et à la teinte des lignes).
  const serializedData = JSON.parse(JSON.stringify(data.map((bail) => ({
    ...bail,
    paid: isBailPaid(bail) ? paymentKind(bail) : null,
    affiliate: bail.property?.owner?.referral ? { id: bail.property.owner.referral.affiliate.id, name: bail.property.owner.referral.affiliate.company } : null,
  }))));

  return {
    data: serializedData,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

/**
 * Nombre de dossiers par statut, avec les mêmes filtres de recherche et de
 * paiement que la liste (le filtre de statut est volontairement ignoré : les
 * onglets d'étape s'en servent pour afficher leurs propres compteurs).
 */
export async function getLeaseStatusCounts(params: {
  search?: string;
  payment?: "paid" | "unpaid";
  notaire?: string;
  family?: string;
  affiliate?: string;
}): Promise<Record<string, number>> {
  await requireStaff();

  const where: any = { ...notaireWhere(params.notaire), ...familyWhere(params.family), ...affiliateWhere(params.affiliate) };
  if (params.payment === "paid") where.AND = [PAID_WHERE];
  else if (params.payment === "unpaid") where.AND = [UNPAID_WHERE];
  if (params.search) {
    where.AND = [...(where.AND ?? []), await bailSearchWhere(params.search)];
  }

  const groups = await prisma.bail.groupBy({ by: ["status"], where, _count: { _all: true } });
  const counts: Record<string, number> = {};
  for (const g of groups) counts[g.status] = g._count._all;
  return counts;
}

export async function getLeasePaymentCounts(params: {
  search?: string;
  status?: string | string[];
  propertyId?: string;
  tenantId?: string;
  notaire?: string;
  family?: string;
  affiliate?: string;
}) {
  await requireStaff();

  const baseWhere: any = { ...notaireWhere(params.notaire), ...familyWhere(params.family), ...affiliateWhere(params.affiliate) };

  if (params.status) {
    const statuses = Array.isArray(params.status)
      ? params.status
      : params.status.split(",").filter(Boolean);

    if (statuses.length > 0) {
      baseWhere.status = statuses.length === 1
        ? (statuses[0] as BailStatus)
        : { in: statuses as BailStatus[] };
    }
  }

  if (params.propertyId) {
    baseWhere.propertyId = params.propertyId;
  }

  if (params.tenantId) {
    baseWhere.parties = {
      some: { id: params.tenantId },
    };
  }

  if (params.search) {
    baseWhere.AND = [...(baseWhere.AND ?? []), await bailSearchWhere(params.search)];
  }

  const [total, unpaid, paid] = await Promise.all([
    prisma.bail.count({ where: baseWhere }),
    prisma.bail.count({ where: { AND: [baseWhere, UNPAID_WHERE] } }),
    prisma.bail.count({ where: { AND: [baseWhere, PAID_WHERE] } }),
  ]);

  return { total, unpaid, paid };
}

// Obtenir tous les baux (pour filtrage côté client)
export async function getAllBails() {
  await requireStaff();

  const data = await prisma.bail.findMany({
    include: {
      property: {
        include: {
          owner: {
            include: {
              persons: {
                orderBy: { isPrimary: 'desc' },
              },
              entreprise: true,
            },
          },
        },
      },
      parties: {
        include: {
          persons: {
            orderBy: { isPrimary: 'desc' },
          },
          entreprise: true,
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  // Sérialiser les données
  const serializedData = JSON.parse(JSON.stringify(data));

  return serializedData;
}

// Schéma pour créer un locataire avec juste l'email
const createTenantForLeaseSchema = z.object({
  bailId: z.string().cuid("ID de bail invalide"),
  email: z.string()
    .email("Email invalide")
    .max(100, "L'email est trop long")
    .toLowerCase()
    .trim(),
  // Date de prise d'effet et jour de paiement : à fournir ici si le bail ne les a pas encore (ils se
  // demandent avec le locataire, dans le même parcours).
  effectiveDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide"), z.literal("")]).optional(),
  paymentDay: z.union([z.number().int().min(1).max(31), z.string().regex(/^\d{1,2}$/, PAYMENT_DAY_INVALID), z.literal("")]).optional(),
});

// Schéma pour créer un locataire depuis un email (sans bailId)
const createTenantFromEmailSchema = z.object({
  email: z.string()
    .email("Email invalide")
    .max(100, "L'email est trop long")
    .toLowerCase()
    .trim(),
});

/**
 * Ce que l'écran « Ajouter un locataire » doit demander : la date de prise d'effet et le jour de paiement
 * déjà enregistrés sur le bail, ou vides s'ils restent à saisir.
 */
export async function getBailTenantDates(bailId: string): Promise<{ effectiveDate: string | null; paymentDay: number | null; needed: boolean }> {
  await requireAuth();
  const bail = await prisma.bail.findUnique({
    where: { id: bailId },
    select: { effectiveDate: true, paymentDay: true, createdAt: true, status: true, property: { select: { ownerId: true } } },
  });
  if (!bail) throw new Error("Bail introuvable");
  await requireClientAccess(bail.property.ownerId);
  const effectiveDate = effectiveDateGiven(bail) && bail.effectiveDate ? bail.effectiveDate.toISOString().slice(0, 10) : null;
  return { effectiveDate, paymentDay: bail.paymentDay, needed: missingTenantDates({ effectiveDate, paymentDay: bail.paymentDay }).length > 0 };
}

// Créer un locataire pour un bail existant (e-mail, et date d'effet + jour de paiement s'ils manquent)
export async function createTenantForLease(data: unknown) {
  return guardAction(() => createTenantForLeaseUnguarded(data));
}

async function createTenantForLeaseUnguarded(data: unknown) {
  const user = await requireAuth();
  const validated = createTenantForLeaseSchema.parse(data);

  // Récupérer le bail avec ses parties et le bien
  const bail = await prisma.bail.findUnique({
    where: { id: validated.bailId },
    include: {
      property: true,
      parties: true,
      commercialTerms: { select: { derogatoryMonths: true } },
    },
  });

  if (!bail) {
    throw new Error("Bail introuvable");
  }
  // Seulement le propriétaire du bien (ou l'équipe).
  await requireClientAccess(bail.property.ownerId);

  // Vérifier s'il y a déjà un locataire connecté au bail
  const existingTenant = bail.parties.find(
    (party) => party.profilType === ProfilType.LOCATAIRE
  );

  if (existingTenant) {
    throw new Error("Un locataire est déjà connecté à ce bail");
  }

  // Avec un locataire, la date de prise d'effet et le jour de paiement sont exigés : ceux du bail s'ils
  // existent déjà, sinon ceux fournis ici. Vérifié avant de créer quoi que ce soit.
  const givenDate = validated.effectiveDate ? new Date(`${validated.effectiveDate}T00:00:00.000Z`) : null;
  const tenantEffectiveDate = givenDate ?? (effectiveDateGiven(bail) ? bail.effectiveDate : null);
  const givenDay = validated.paymentDay === "" || validated.paymentDay === undefined ? null : Number(validated.paymentDay);
  const tenantPaymentDay = givenDay ?? bail.paymentDay ?? null;
  if (missingTenantDates({ effectiveDate: tenantEffectiveDate, paymentDay: tenantPaymentDay }).length > 0) {
    throw new Error(DATES_REQUIRED_WITH_TENANT);
  }
  assertEffectiveDate(tenantEffectiveDate, bail.effectiveDate);
  assertPaymentDay(givenDay, bail.paymentDay);

  // Chercher une personne existante avec cet email (toutes profils confondus)
  const existingPerson = await prisma.person.findUnique({
    where: { email: validated.email },
    include: { client: true },
  });

  let tenant = existingPerson?.client ?? null;

  if (tenant && tenant.profilType !== ProfilType.LOCATAIRE) {
    throw new Error(
      "Cet email est déjà associé à un compte existant. Veuillez utiliser un email différent ou contacter le support."
    );
  }

  if (!tenant) {
    // Créer un nouveau locataire avec une personne associée
    tenant = await prisma.client.create({
      data: {
        type: ClientType.PERSONNE_PHYSIQUE,
        profilType: ProfilType.LOCATAIRE,
        createdById: user.id,
        persons: {
          create: {
            email: validated.email,
            isPrimary: true,
            createdById: user.id,
          },
        },
      },
    });

    // Notification pour ajout de locataire à un bail
    await createNotificationForAllUsers(
      NotificationType.CLIENT_CREATED,
      "BAIL",
      bail.id,
      user.id,
      {
        createdByForm: false,
        profileType: ProfilType.LOCATAIRE,
        bailPropertyLabel: bail.property?.label || bail.property?.fullAddress?.split(",")[0] || null,
      }
    );
  }

  // Connecter le locataire au bail + passer à PENDING_VALIDATION si en attente de locataire.
  // La date de prise d'effet et le jour de paiement sont enregistrés dans la même écriture.
  await prisma.bail.update({
    where: { id: validated.bailId },
    data: {
      parties: { connect: { id: tenant.id } },
      effectiveDate: tenantEffectiveDate,
      paymentDay: tenantPaymentDay,
      // Date de fin : calculée d'après le type de bail et la date de prise d'effet, comme à la création
      // (une date de fin déjà enregistrée n'est pas remplacée).
      ...(bail.endDate ? {} : { endDate: computeBailEndDate(tenantEffectiveDate, bail.bailType, bail.commercialTerms?.derogatoryMonths ?? null) }),
    },
  });

  // Vérifier si un IntakeLink existe déjà pour ce locataire et ce bail
  let tenantIntakeLink = await prisma.intakeLink.findFirst({
    where: {
      clientId: tenant.id,
      bailId: validated.bailId,
      target: "TENANT",
    },
  });

  if (!tenantIntakeLink) {
    // Créer un nouvel IntakeLink
    tenantIntakeLink = await prisma.intakeLink.create({
      data: {
        target: "TENANT",
        clientId: tenant.id,
        propertyId: bail.propertyId,
        bailId: validated.bailId,
        createdById: user.id,
      },
    });
  }

  // Déclencher l'envoi d'email au locataire avec le formulaire via Inngest (asynchrone, ne bloque pas le rendu)
  await createBailAuditLog({
    bailId: validated.bailId,
    eventType: BailAuditEventType.TENANT_ADDED,
    actorId: user.id,
    actorName: getActorName(user),
    tenantId: tenant.id,
    tenantName: getClientDisplayName(tenant as any) || validated.email,
  });

  if (bail.status === BailStatus.AWAITING_TENANT) {
    await changeBailStatus({ bailId: validated.bailId, from: BailStatus.AWAITING_TENANT, to: BailStatus.AWAITING_TENANT_FORM, actor: user });
  }

  const baseUrl = process.env.NEXT_PUBLIC_URL || "http://localhost:3000";
  const tenantFormUrl = `${baseUrl}/intakes/${tenantIntakeLink.token}`;

  try {
    await triggerTenantFormEmail({
      to: validated.email,
      firstName: "",
      lastName: "",
      formUrl: tenantFormUrl,
    });
  } catch (error) {
    console.error("Erreur lors du déclenchement de l'email au locataire:", error);
    // On continue même si l'email échoue
  }

  revalidatePath("/interface/baux");
  revalidatePath(`/interface/baux/${validated.bailId}`);
  revalidatePath("/interface/clients");
  revalidatePath("/client/proprietaire");

  return { tenant, tenantIntakeLink };
}

// Créer un locataire depuis un email (sans bailId) - pour utilisation lors de la création de bail
export async function createTenantFromEmail(data: unknown) {
  const user = await requireAuth();
  // Réservé à l'équipe et aux propriétaires (un locataire ou un notaire ne crée pas de locataire).
  if (!STAFF_ROLES.includes(user.role)) await requireProprietaireAuth();
  const validated = createTenantFromEmailSchema.parse(data);

  // Chercher un locataire existant avec cet email dans ses persons
  let tenant = await prisma.client.findFirst({
    where: {
      profilType: ProfilType.LOCATAIRE,
      persons: {
        some: {
          email: validated.email,
        },
      },
    },
    include: {
      persons: { where: { isPrimary: true }, take: 1 },
      entreprise: true,
    },
  });

  if (!tenant) {
    // Créer un nouveau locataire avec une personne associée
    tenant = await prisma.client.create({
      data: {
        type: ClientType.PERSONNE_PHYSIQUE,
        profilType: ProfilType.LOCATAIRE,
        createdById: user.id,
        persons: {
          create: {
            email: validated.email,
            isPrimary: true,
            createdById: user.id,
          },
        },
      },
      include: {
        persons: { where: { isPrimary: true }, take: 1 },
        entreprise: true,
      },
    });

    // Notification pour création de locataire
    await createNotificationForAllUsers(
      NotificationType.CLIENT_CREATED,
      "CLIENT",
      tenant.id,
      user.id,
      { createdByForm: false, profileType: ProfilType.LOCATAIRE }
    );
  }

  revalidatePath("/interface/clients");
  return tenant;
}

// Récupérer les locataires qui étaient en commun dans un bail avec un propriétaire
export async function getCommonTenantsForOwner(ownerId: string) {
  // Appelable depuis le navigateur : seulement l'équipe ou l'utilisateur de ce client.
  await requireClientAccess(ownerId);
  await requireAuth();

  // Récupérer tous les baux où ce propriétaire est partie
  const bails = await prisma.bail.findMany({
    where: {
      parties: {
        some: {
          id: ownerId,
        },
      },
      property: {
        ownerId: ownerId,
      },
    },
    include: {
      parties: {
        where: {
          profilType: ProfilType.LOCATAIRE,
        },
        include: {
          persons: { where: { isPrimary: true }, take: 1 },
          entreprise: true,
        },
      },
    },
  });

  // Extraire les locataires uniques
  const tenantMap = new Map();
  bails.forEach((bail) => {
    bail.parties.forEach((party) => {
      if (party.profilType === ProfilType.LOCATAIRE && !tenantMap.has(party.id)) {
        tenantMap.set(party.id, party);
      }
    });
  });

  return Array.from(tenantMap.values());
}

// Types pour les données manquantes d'un bail
export interface BailMissingDataPerson {
  personId: string;
  personName: string;
  isPrimary: boolean;
  missingFields: string[];
  missingDocuments: string[];
}

export interface BailMissingDataClient {
  clientId: string;
  clientName: string;
  clientType: ClientType;
  profilType: ProfilType;
  completionStatus: string;
  persons: BailMissingDataPerson[];
  entreprise: {
    missingFields: string[];
    missingDocuments: string[];
  } | null;
  clientDocuments: string[];
  generalDocuments: string[];
  totalMissingFields: number;
  totalMissingDocuments: number;
}

export interface BailMissingDataProperty {
  propertyId: string;
  propertyLabel: string;
  propertyAddress: string;
  completionStatus: string;
  missingFields: string[];
  missingDocuments: string[];
}

export interface BailMissingDataBail {
  missingFields: string[];
  totalMissing: number;
}

export interface BailCompleteMissingData {
  bail: BailMissingDataBail;
  owner: BailMissingDataClient | null;
  tenant: BailMissingDataClient | null;
  property: BailMissingDataProperty | null;
  isComplete: boolean;
  totalMissing: number;
}

// Fonction pour récupérer toutes les données manquantes d'un bail
export async function getBailMissingData(bailId: string): Promise<BailCompleteMissingData | null> {
  await requireStaff();
  
  const { checkClientCompletionDetailed, checkPropertyCompletion } = await import("@/lib/utils/completion-status");
  
  try {
    // Récupérer le bail avec toutes ses relations
    const bail = await prisma.bail.findUnique({
      where: { id: bailId },
      include: {
        property: {
          include: {
            documents: { where: SENT_DOCUMENTS },
          },
        },
        parties: {
          include: {
            persons: true,
            entreprise: true,
          },
        },
        commercialTerms: { select: { previouslyLet: true } },
      },
    });

    if (!bail) {
      return null;
    }

    // Trouver propriétaire et locataire
    const owner = bail.parties.find(p => p.profilType === ProfilType.PROPRIETAIRE);
    const tenant = bail.parties.find(p => p.profilType === ProfilType.LOCATAIRE);
    
    // Vérifier les données du bail lui-même
    const bailMissingFields: string[] = [];
    
    // Champs obligatoires du bail
    if (!bail.rentAmount || bail.rentAmount <= 0) {
      bailMissingFields.push("rentAmount");
    }
    if (!bail.effectiveDate) {
      bailMissingFields.push("effectiveDate");
    }
    if (!bail.paymentDay) {
      bailMissingFields.push("paymentDay");
    }
    if (!bail.securityDeposit && bail.securityDeposit !== 0) {
      bailMissingFields.push("securityDeposit");
    }
    if (!tenant) {
      bailMissingFields.push("tenant");
    }
    if (!owner) {
      bailMissingFields.push("owner");
    }
    if (!bail.property) {
      bailMissingFields.push("property");
    }

    // Vérifier les données du propriétaire
    let ownerMissingData: BailMissingDataClient | null = null;
    if (owner) {
      const ownerCompletion = await checkClientCompletionDetailed(owner.id);
      
      // Calculer les totaux
      let totalMissingFields = 0;
      let totalMissingDocuments = 0;
      
      for (const person of ownerCompletion.missingData.persons) {
        totalMissingFields += person.missingFields.length;
        totalMissingDocuments += person.missingDocuments.length;
      }
      
      if (ownerCompletion.missingData.entreprise) {
        totalMissingFields += ownerCompletion.missingData.entreprise.missingFields.length;
        totalMissingDocuments += ownerCompletion.missingData.entreprise.missingDocuments.length;
      }
      
      totalMissingDocuments += ownerCompletion.missingData.clientDocuments.length;
      totalMissingDocuments += ownerCompletion.missingData.generalDocuments.length;
      
      // Déterminer le nom du propriétaire
      const primaryPerson = owner.persons?.find(p => p.isPrimary) || owner.persons?.[0];
      const ownerName = owner.type === ClientType.PERSONNE_PHYSIQUE
        ? primaryPerson
          ? `${primaryPerson.firstName || ""} ${primaryPerson.lastName || ""}`.trim() || primaryPerson.email || "Propriétaire"
          : "Propriétaire"
        : owner.entreprise?.legalName || owner.entreprise?.name || "Entreprise propriétaire";

      ownerMissingData = {
        clientId: owner.id,
        clientName: ownerName,
        clientType: owner.type,
        profilType: owner.profilType,
        completionStatus: owner.completionStatus,
        persons: ownerCompletion.missingData.persons.map(p => ({
          ...p,
          missingDocuments: p.missingDocuments as string[],
        })),
        entreprise: ownerCompletion.missingData.entreprise ? {
          missingFields: ownerCompletion.missingData.entreprise.missingFields,
          missingDocuments: ownerCompletion.missingData.entreprise.missingDocuments as string[],
        } : null,
        clientDocuments: ownerCompletion.missingData.clientDocuments as string[],
        generalDocuments: ownerCompletion.missingData.generalDocuments as string[],
        totalMissingFields,
        totalMissingDocuments,
      };
    }

    // Vérifier les données du locataire
    let tenantMissingData: BailMissingDataClient | null = null;
    if (tenant) {
      const tenantCompletion = await checkClientCompletionDetailed(tenant.id);
      
      // Calculer les totaux
      let totalMissingFields = 0;
      let totalMissingDocuments = 0;
      
      for (const person of tenantCompletion.missingData.persons) {
        totalMissingFields += person.missingFields.length;
        totalMissingDocuments += person.missingDocuments.length;
      }
      
      if (tenantCompletion.missingData.entreprise) {
        totalMissingFields += tenantCompletion.missingData.entreprise.missingFields.length;
        totalMissingDocuments += tenantCompletion.missingData.entreprise.missingDocuments.length;
      }
      
      totalMissingDocuments += tenantCompletion.missingData.clientDocuments.length;
      totalMissingDocuments += tenantCompletion.missingData.generalDocuments.length;
      
      // Déterminer le nom du locataire
      const primaryPerson = tenant.persons?.find(p => p.isPrimary) || tenant.persons?.[0];
      const tenantName = tenant.type === ClientType.PERSONNE_PHYSIQUE
        ? primaryPerson
          ? `${primaryPerson.firstName || ""} ${primaryPerson.lastName || ""}`.trim() || primaryPerson.email || "Locataire"
          : "Locataire"
        : tenant.entreprise?.legalName || tenant.entreprise?.name || "Entreprise locataire";

      tenantMissingData = {
        clientId: tenant.id,
        clientName: tenantName,
        clientType: tenant.type,
        profilType: tenant.profilType,
        completionStatus: tenant.completionStatus,
        persons: tenantCompletion.missingData.persons.map(p => ({
          ...p,
          missingDocuments: p.missingDocuments as string[],
        })),
        entreprise: tenantCompletion.missingData.entreprise ? {
          missingFields: tenantCompletion.missingData.entreprise.missingFields,
          missingDocuments: tenantCompletion.missingData.entreprise.missingDocuments as string[],
        } : null,
        clientDocuments: tenantCompletion.missingData.clientDocuments as string[],
        generalDocuments: tenantCompletion.missingData.generalDocuments as string[],
        totalMissingFields,
        totalMissingDocuments,
      };
    }

    // Vérifier les données du bien
    let propertyMissingData: BailMissingDataProperty | null = null;
    if (bail.property) {
      const propertyCompletion = await checkPropertyCompletion(bail.property.id);

      // Pièces propres à ce bail : bail commercial (règlement du centre…) ou déclaration
      // d'occupation dans une ville à loyers encadrés.
      const occupancyDeclarationRequired =
        bail.bailFamily !== BailFamille.COMMERCIAL &&
        requiresOccupancyDeclaration(await assessRentCap({ property: bail.property, bail }));
      const propertyKinds = new Set<string>(bail.property.documents.map((doc) => doc.kind));
      for (const rule of getBailDocumentRules({
        bailFamily: bail.bailFamily,
        property: bail.property,
        previouslyLet: bail.commercialTerms?.previouslyLet,
        occupancyDeclarationRequired,
      })) {
        if (rule.required && rule.target === "property" && !propertyKinds.has(rule.kind) && !propertyCompletion.missingDocuments.includes(rule.kind as any)) {
          propertyCompletion.missingDocuments.push(rule.kind as any);
        }
      }
      
      propertyMissingData = {
        propertyId: bail.property.id,
        propertyLabel: bail.property.label || "",
        propertyAddress: bail.property.fullAddress,
        completionStatus: bail.property.completionStatus,
        missingFields: propertyCompletion.missingFields,
        missingDocuments: propertyCompletion.missingDocuments as string[],
      };
    }

    // Calculer le total général
    const totalMissing = 
      bailMissingFields.length +
      (ownerMissingData ? ownerMissingData.totalMissingFields + ownerMissingData.totalMissingDocuments : 0) +
      (tenantMissingData ? tenantMissingData.totalMissingFields + tenantMissingData.totalMissingDocuments : 0) +
      (propertyMissingData ? propertyMissingData.missingFields.length + propertyMissingData.missingDocuments.length : 0);

    const isComplete = totalMissing === 0;

    return {
      bail: {
        missingFields: bailMissingFields,
        totalMissing: bailMissingFields.length,
      },
      owner: ownerMissingData,
      tenant: tenantMissingData,
      property: propertyMissingData,
      isComplete,
      totalMissing,
    };
  } catch (error) {
    console.error("Erreur lors de la récupération des données manquantes du bail:", error);
    return null;
  }
}



// ─────────────────────────────────────────────────────────────────────────────
// Brouillons de bail depuis l'interface client
// Identifiés par : status=DRAFT + paidAt IS NULL + property.ownerId = clientId
// ─────────────────────────────────────────────────────────────────────────────

export async function saveBailDraft(data: {
  propertyId: string;
  draftBailId?: string;
  tenantId?: string;
  bailType?: string;
  rentAmount?: string;
  monthlyCharges?: string;
  securityDeposit?: string;
  effectiveDate?: string;
  endDate?: string;
  paymentDay?: string;
  notaryFeesShared?: "yes" | "no";
  rentRules?: Partial<RentRulesFormValues>;
  dpeClass?: string;
}) {
  const { client } = await requireProprietaireAuth();

  const property = await prisma.property.findUnique({
    where: { id: data.propertyId },
    select: { ownerId: true },
  });
  if (!property || property.ownerId !== client.id) {
    throw new Error("Bien introuvable ou accès refusé");
  }
  // Le locataire choisi doit être un client locataire (pas le dossier d'un autre propriétaire).
  if (data.tenantId) {
    const tenant = await prisma.client.findUnique({ where: { id: data.tenantId }, select: { profilType: true } });
    if (!tenant || tenant.profilType !== ProfilType.LOCATAIRE) throw new Error("Locataire introuvable");
  }

  const rentAmount = data.rentAmount ? (parseInt(data.rentAmount, 10) || 0) : 0;
  const monthlyCharges = data.monthlyCharges ? (parseInt(data.monthlyCharges, 10) || 0) : 0;
  const securityDeposit = data.securityDeposit ? (parseInt(data.securityDeposit, 10) || 0) : 0;
  // Sans date saisie, la date d'effet reste vide (jamais la date du jour).
  const effectiveDate = data.effectiveDate ? new Date(data.effectiveDate) : null;
  const draft = data.draftBailId
    ? await prisma.bail.findUnique({ where: { id: data.draftBailId }, select: { effectiveDate: true, paymentDay: true } })
    : undefined;
  assertEffectiveDate(effectiveDate, draft === undefined ? undefined : draft?.effectiveDate ?? null);
  assertPaymentDay(data.paymentDay, draft?.paymentDay ?? null);
  const endDate = data.endDate ? new Date(data.endDate) : null;
  const paymentDay = data.paymentDay ? (parseInt(data.paymentDay, 10) || null) : null;
  const notaryFeesShared = data.notaryFeesShared ? data.notaryFeesShared === "yes" : null;
  const bailType = (data.bailType as BailType) || BailType.BAIL_NU_3_ANS;
  if (data.dpeClass && (Object.values(EnergyClass) as string[]).includes(data.dpeClass)) {
    await fillPropertyDpe(data.propertyId, data.dpeClass);
  }
  // Réponses du contrôle du loyer, enregistrées telles quelles (le complément se chiffre à la création).
  const rentRulesData = data.rentRules ? rentRulesFromForm(data.rentRules) : {};

  if (data.draftBailId) {
    // Vérifier que le brouillon appartient bien au client et n'est pas payé
    const existing = await prisma.bail.findUnique({
      where: { id: data.draftBailId },
      include: { property: { select: { ownerId: true } }, parties: { select: { id: true } } },
    });
    if (!existing || existing.property.ownerId !== client.id || existing.paidAt !== null) {
      throw new Error("Brouillon introuvable ou déjà finalisé");
    }

    const tenantConnects = data.tenantId
      ? [{ id: client.id }, { id: data.tenantId }]
      : existing.parties.map((p: any) => ({ id: p.id }));

    await prisma.bail.update({
      where: { id: data.draftBailId },
      data: {
        bailType,
        rentAmount,
        monthlyCharges,
        securityDeposit,
        effectiveDate,
        endDate,
        paymentDay,
        notaryFeesShared,
        ...rentRulesData,
        parties: { set: tenantConnects },
      },
    });

    revalidatePath("/client/proprietaire");
    return { bailId: data.draftBailId };
  }

  await assertNewBailAllowed(data.propertyId);

  // Créer un nouveau brouillon
  const bail = await prisma.bail.create({
    data: {
      bailType,
      bailFamily: BailFamille.HABITATION,
      status: BailStatus.DRAFT,
      rentAmount,
      monthlyCharges,
      securityDeposit,
      effectiveDate,
      endDate,
      paymentDay,
      notaryFeesShared,
      ...rentRulesData,
      propertyId: data.propertyId,
      parties: {
        connect: data.tenantId
          ? [{ id: client.id }, { id: data.tenantId }]
          : [{ id: client.id }],
      },
    },
  });

  revalidatePath("/client/proprietaire");
  return { bailId: bail.id };
}

export async function deleteBailDraft(bailId: string) {
  const { client } = await requireProprietaireAuth();

  const bail = await prisma.bail.findUnique({
    where: { id: bailId },
    include: { property: { select: { ownerId: true } } },
  });
  if (!bail || bail.property.ownerId !== client.id || bail.paidAt !== null) {
    throw new Error("Brouillon introuvable ou déjà finalisé");
  }

  await prisma.bail.delete({ where: { id: bailId } });
  revalidatePath("/client/proprietaire");
  return { success: true };
}

export async function getClientBailDrafts(clientId: string) {
  // Appelable depuis le navigateur : seulement l'équipe ou l'utilisateur de ce client.
  await requireClientAccess(clientId);
  const drafts = await prisma.bail.findMany({
    where: {
      status: BailStatus.DRAFT,
      paidAt: null,
      property: { ownerId: clientId },
      // Exclure les baux liés à un IntakeLink PENDING du propriétaire (créés via /commencer)
      intakes: { none: { status: "PENDING", clientId: clientId } },
    },
    select: {
      id: true,
      bailType: true,
      rentAmount: true,
      monthlyCharges: true,
      effectiveDate: true,
      paymentDay: true,
      createdAt: true,
      updatedAt: true,
      property: { select: { id: true, label: true, fullAddress: true } },
      parties: {
        select: {
          id: true,
          profilType: true,
          persons: {
            where: { isPrimary: true },
            take: 1,
            select: { firstName: true, lastName: true, email: true },
          },
          entreprise: { select: { legalName: true, name: true } },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return drafts.map((d) => ({
    ...d,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
    effectiveDate: d.effectiveDate ? d.effectiveDate.toISOString() : null,
  }));
}

export async function getDraftBailForClient(bailId: string, clientId: string) {
  // Appelable depuis le navigateur : seulement l'équipe ou l'utilisateur de ce client.
  await requireClientAccess(clientId);
  const bail = await prisma.bail.findUnique({
    where: { id: bailId },
    include: {
      property: { select: { id: true, ownerId: true, label: true, fullAddress: true } },
      parties: {
        select: {
          id: true,
          profilType: true,
          persons: { where: { isPrimary: true }, take: 1, select: { firstName: true, lastName: true, email: true } },
          entreprise: { select: { legalName: true, name: true } },
        },
      },
    },
  });

  if (!bail || bail.property.ownerId !== clientId || bail.paidAt !== null || bail.status !== "DRAFT") {
    return null;
  }

  const tenant = bail.parties.find((p) => p.profilType === "LOCATAIRE");
  // Sans loyer, l'étape « Détails du bail » n'a pas été remplie. Les anciens brouillons portaient une
  // date d'effet provisoire (le jour de leur création) : sans jour de paiement et avec cette date-là,
  // l'étape des dates n'a pas été remplie non plus. On ne les présente pas comme des saisies.
  const rentSaved = bail.rentAmount > 0;
  const datesSaved = effectiveDateGiven(bail);

  return {
    id: bail.id,
    bailType: bail.bailType,
    rentAmount: bail.rentAmount,
    monthlyCharges: rentSaved ? bail.monthlyCharges : null,
    securityDeposit: rentSaved ? bail.securityDeposit : null,
    effectiveDate: datesSaved && bail.effectiveDate ? bail.effectiveDate.toISOString().split("T")[0] : null,
    endDate: null,
    paymentDay: bail.paymentDay,
    notaryFeesShared: bail.notaryFeesShared,
    propertyId: bail.property.id,
    tenantId: tenant?.id ?? null,
    rentRules: rentRulesToForm(bail),
  };
}
