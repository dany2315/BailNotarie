-- Journal des modifications étendu à tout le dossier : fiches des clients, bien, bail, conditions commerciales,
-- pièces et décisions sur les diagnostics. La table du journal de la fiche client (créée par la migration
-- précédente, sur staging seulement) est renommée et élargie : ses lignes sont gardées.
-- Plus de clé étrangère : une ligne écrite pendant une transaction qui crée la fiche ne doit pas être refusée,
-- et le journal survit à la suppression de ce qu'il décrit.

-- CreateEnum
CREATE TYPE "public"."DataChangeAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE');

-- Rename
ALTER TABLE "public"."ClientDataChange" DROP CONSTRAINT "ClientDataChange_clientId_fkey";
ALTER TABLE "public"."ClientDataChange" RENAME TO "DataChange";
ALTER TABLE "public"."DataChange" RENAME CONSTRAINT "ClientDataChange_pkey" TO "DataChange_pkey";
ALTER INDEX "public"."ClientDataChange_clientId_createdAt_idx" RENAME TO "DataChange_clientId_createdAt_idx";
ALTER INDEX "public"."ClientDataChange_personId_idx" RENAME TO "DataChange_personId_idx";

-- AlterTable
ALTER TABLE "public"."DataChange" ALTER COLUMN "clientId" DROP NOT NULL,
ALTER COLUMN "field" DROP NOT NULL,
ADD COLUMN "action" "public"."DataChangeAction" NOT NULL DEFAULT 'UPDATE',
ADD COLUMN "entity" TEXT,
ADD COLUMN "entityId" TEXT,
ADD COLUMN "label" TEXT,
ADD COLUMN "propertyId" TEXT,
ADD COLUMN "bailId" TEXT;

-- Lignes déjà écrites (fiche client) : le modèle est le début du champ (« person.firstName »).
UPDATE "public"."DataChange"
SET "entity" = split_part("field", '.', 1),
    "entityId" = COALESCE("personId", "entrepriseId", "clientId");

ALTER TABLE "public"."DataChange" ALTER COLUMN "entity" SET NOT NULL;

-- CreateIndex
CREATE INDEX "DataChange_entrepriseId_idx" ON "public"."DataChange"("entrepriseId");
CREATE INDEX "DataChange_propertyId_createdAt_idx" ON "public"."DataChange"("propertyId", "createdAt");
CREATE INDEX "DataChange_bailId_createdAt_idx" ON "public"."DataChange"("bailId", "createdAt");
CREATE INDEX "DataChange_entity_entityId_idx" ON "public"."DataChange"("entity", "entityId");
