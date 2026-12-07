-- Comparution : les données vont dans la fiche client (Person, Client, Entreprise), plus de table à part.
-- Journal de toutes les modifications de la fiche (ClientDataChange). Ajouts seuls ; ComparutionFacts n'existe que sur staging et est vide.

-- CreateEnum
CREATE TYPE "public"."Civility" AS ENUM ('M', 'MME');

-- CreateEnum
CREATE TYPE "public"."PacsRegime" AS ENUM ('SEPARATION', 'INDIVISION');

-- CreateEnum
CREATE TYPE "public"."DataChangeSource" AS ENUM ('CLIENT_FORM', 'CLIENT_COMPLEMENT', 'TEAM', 'NOTAIRE', 'AI', 'SYSTEM');

-- DropForeignKey
ALTER TABLE "public"."ComparutionFacts" DROP CONSTRAINT "ComparutionFacts_personId_fkey";

-- DropForeignKey
ALTER TABLE "public"."ComparutionFacts" DROP CONSTRAINT "ComparutionFacts_clientId_fkey";

-- AlterTable
ALTER TABLE "public"."Client" ADD COLUMN     "divorceCourt" TEXT,
ADD COLUMN     "divorceDate" TIMESTAMP(3),
ADD COLUMN     "marriageContractDate" TIMESTAMP(3),
ADD COLUMN     "marriageContractNotary" TEXT,
ADD COLUMN     "pacsRegime" "public"."PacsRegime",
ADD COLUMN     "partnerName" TEXT,
ADD COLUMN     "regimeModified" BOOLEAN,
ADD COLUMN     "unionDate" TIMESTAMP(3),
ADD COLUMN     "unionPlace" TEXT;

-- AlterTable
ALTER TABLE "public"."Person" ADD COLUMN     "birthCountry" TEXT,
ADD COLUMN     "birthName" TEXT,
ADD COLUMN     "civility" "public"."Civility",
ADD COLUMN     "fiscalResident" BOOLEAN;

-- AlterTable
ALTER TABLE "public"."Entreprise" ADD COLUMN     "capital" TEXT,
ADD COLUMN     "rcsCity" TEXT;

-- DropTable
DROP TABLE "public"."ComparutionFacts";

-- CreateTable
CREATE TABLE "public"."ClientDataChange" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "personId" TEXT,
    "entrepriseId" TEXT,
    "field" TEXT NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT,
    "source" "public"."DataChangeSource" NOT NULL,
    "documentId" TEXT,
    "actorId" TEXT,
    "actorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientDataChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClientDataChange_clientId_createdAt_idx" ON "public"."ClientDataChange"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "ClientDataChange_personId_idx" ON "public"."ClientDataChange"("personId");

-- AddForeignKey
ALTER TABLE "public"."ClientDataChange" ADD CONSTRAINT "ClientDataChange_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

