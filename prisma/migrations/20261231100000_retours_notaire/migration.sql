-- Retours du notaire : désignation du bien, partage des frais, acte de naissance (COMEDEC),
-- message automatique sur la provision, demande de retrait du locataire.
-- Uniquement des ajouts : aucune donnée existante n'est modifiée ni supprimée.

-- Nouvelles valeurs
ALTER TYPE "DocumentKind" ADD VALUE IF NOT EXISTS 'BIRTH_CERTIFICATE';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'TENANT_REMOVAL_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PROVISION_MESSAGE_SENT';
CREATE TYPE "TenantRemovalStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED');

-- Nouvelles colonnes, vides sur les dossiers existants
ALTER TABLE "Property" ADD COLUMN "designationUpToDate" TEXT,
ADD COLUMN "designationChanges" TEXT;
ALTER TABLE "Bail" ADD COLUMN "notaryFeesShared" BOOLEAN;
ALTER TABLE "BailMessage" ADD COLUMN "automatic" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DossierNotaireAssignment" ADD COLUMN "provisionMessageSentAt" TIMESTAMP(3);

-- Demandes de retrait du locataire
CREATE TABLE "TenantRemovalRequest" (
    "id" TEXT NOT NULL,
    "bailId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "tenantName" TEXT NOT NULL,
    "reason" TEXT,
    "status" "TenantRemovalStatus" NOT NULL DEFAULT 'PENDING',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "decidedByName" TEXT,
    "answer" TEXT,
    CONSTRAINT "TenantRemovalRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TenantRemovalRequest_bailId_status_idx" ON "TenantRemovalRequest"("bailId", "status");
-- Une seule demande en attente par dossier
CREATE UNIQUE INDEX "TenantRemovalRequest_one_pending" ON "TenantRemovalRequest"("bailId") WHERE "status" = 'PENDING';
ALTER TABLE "TenantRemovalRequest" ADD CONSTRAINT "TenantRemovalRequest_bailId_fkey" FOREIGN KEY ("bailId") REFERENCES "Bail"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Communes raccordées ou non à COMEDEC
CREATE TABLE "ComedecCommune" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "connected" BOOLEAN NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkedByName" TEXT,
    CONSTRAINT "ComedecCommune_pkey" PRIMARY KEY ("key")
);
-- Consultées sur le site officiel (passeport.ants.gouv.fr) le 31/12/2026
INSERT INTO "ComedecCommune" ("key", "name", "department", "connected", "checkedByName") VALUES
('PARIS|75', 'Paris', '75', true, 'Site officiel'),
('SARCELLES|95', 'Sarcelles', '95', true, 'Site officiel')
ON CONFLICT ("key") DO NOTHING;
