-- Affiliation (Espace Pro) et prospection de professionnels : nouvelles tables seulement.
-- Aucune table existante n'est modifiée, aucune ligne existante n'est écrite.

-- CreateEnum
CREATE TYPE "public"."AffiliateStatus" AS ENUM ('ACTIVE', 'REVIEW', 'SUSPENDED', 'REFUSED');

-- CreateEnum
CREATE TYPE "public"."AffiliateCommissionKind" AS ENUM ('HABITATION', 'COMMERCIAL');

-- CreateEnum
CREATE TYPE "public"."AffiliateCommissionStatus" AS ENUM ('AVAILABLE', 'BLOCKED', 'REQUESTED', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "public"."AffiliateWithdrawalStatus" AS ENUM ('REQUESTED', 'PAID', 'REFUSED');

-- CreateTable
CREATE TABLE "public"."Affiliate" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "public"."AffiliateStatus" NOT NULL DEFAULT 'ACTIVE',
    "statusReason" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "job" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "siren" TEXT NOT NULL,
    "siret" TEXT NOT NULL,
    "legalForm" TEXT,
    "nafCode" TEXT,
    "address" TEXT,
    "directors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rateHousing" INTEGER NOT NULL DEFAULT 1500,
    "rateHousingTier" INTEGER NOT NULL DEFAULT 2000,
    "rateCommercial" INTEGER NOT NULL DEFAULT 2500,
    "termsVersion" TEXT NOT NULL,
    "termsAcceptedAt" TIMESTAMP(3) NOT NULL,
    "mailActivity" BOOLEAN NOT NULL DEFAULT true,
    "mailStalled" BOOLEAN NOT NULL DEFAULT true,
    "mailMonthly" BOOLEAN NOT NULL DEFAULT true,
    "ibanLast4" TEXT,
    "beneficiarySince" TIMESTAMP(3),
    "celebratedAt" TIMESTAMP(3),
    "prospectId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Affiliate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AffiliateReferral" (
    "id" TEXT NOT NULL,
    "affiliateId" TEXT NOT NULL,
    "clientId" TEXT,
    "name" TEXT,
    "email" TEXT,
    "token" TEXT,
    "via" TEXT NOT NULL,
    "invitedAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    "registeredAt" TIMESTAMP(3),
    "nudgedAt" TIMESTAMP(3),
    "stalledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AffiliateReferral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AffiliateLinkOpen" (
    "affiliateId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "via" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AffiliateLinkOpen_pkey" PRIMARY KEY ("affiliateId","day","via")
);

-- CreateTable
CREATE TABLE "public"."AffiliateCommission" (
    "id" TEXT NOT NULL,
    "affiliateId" TEXT NOT NULL,
    "referralId" TEXT,
    "bailId" TEXT,
    "kind" "public"."AffiliateCommissionKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "public"."AffiliateCommissionStatus" NOT NULL DEFAULT 'AVAILABLE',
    "ownerName" TEXT NOT NULL,
    "reason" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedByName" TEXT,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawalId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AffiliateCommission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AffiliateWithdrawal" (
    "id" TEXT NOT NULL,
    "affiliateId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "public"."AffiliateWithdrawalStatus" NOT NULL DEFAULT 'REQUESTED',
    "reason" TEXT,
    "invoiceKey" TEXT NOT NULL,
    "invoiceName" TEXT NOT NULL,
    "ribKey" TEXT,
    "ribName" TEXT,
    "ibanCipher" TEXT,
    "ibanLast4" TEXT NOT NULL,
    "handledAt" TIMESTAMP(3),
    "handledByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AffiliateWithdrawal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AffiliateLog" (
    "id" TEXT NOT NULL,
    "affiliateId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT,
    "actorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AffiliateLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Prospect" (
    "id" TEXT NOT NULL,
    "societe" TEXT NOT NULL,
    "metier" TEXT NOT NULL,
    "prenom" TEXT NOT NULL DEFAULT '',
    "nom" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "telephone" TEXT NOT NULL DEFAULT '',
    "site" TEXT NOT NULL DEFAULT '',
    "ville" TEXT NOT NULL DEFAULT '',
    "codePostal" TEXT NOT NULL DEFAULT '',
    "siret" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT '',
    "sourceUrl" TEXT NOT NULL DEFAULT '',
    "collecteLe" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'a_contacter',
    "relance" TEXT,
    "waiting" BOOLEAN NOT NULL DEFAULT false,
    "optedOut" BOOLEAN NOT NULL DEFAULT false,
    "affiliateId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Prospect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ProspectEvent" (
    "id" TEXT NOT NULL,
    "prospectId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "text" TEXT,
    "messageId" TEXT,
    "authorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProspectEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ProspectTemplate" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProspectTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ProspectCampaign" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "messages" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'en_cours',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProspectCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ProspectRecipient" (
    "campaignId" TEXT NOT NULL,
    "prospectId" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "sent" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "next" TEXT,
    "state" TEXT NOT NULL DEFAULT 'en_cours',
    "reason" TEXT,
    "opened" BOOLEAN NOT NULL DEFAULT false,
    "replied" BOOLEAN NOT NULL DEFAULT false,
    "registered" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ProspectRecipient_pkey" PRIMARY KEY ("campaignId","prospectId")
);

-- CreateTable
CREATE TABLE "public"."ProspectDraft" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProspectDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ProspectBlocked" (
    "id" TEXT NOT NULL,
    "societe" TEXT NOT NULL DEFAULT '',
    "ville" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "telephone" TEXT NOT NULL DEFAULT '',
    "siret" TEXT NOT NULL DEFAULT '',
    "day" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProspectBlocked_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ProspectionSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "senderName" TEXT NOT NULL DEFAULT 'David',
    "senderRole" TEXT NOT NULL DEFAULT 'Fondateur de BailNotarie',
    "senderEmail" TEXT NOT NULL DEFAULT '',
    "dailyLimit" INTEGER,
    "fallbacks" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProspectionSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Affiliate_userId_key" ON "public"."Affiliate"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Affiliate_code_key" ON "public"."Affiliate"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Affiliate_siret_key" ON "public"."Affiliate"("siret");

-- CreateIndex
CREATE INDEX "Affiliate_siren_idx" ON "public"."Affiliate"("siren");

-- CreateIndex
CREATE INDEX "Affiliate_status_idx" ON "public"."Affiliate"("status");

-- CreateIndex
CREATE UNIQUE INDEX "AffiliateReferral_clientId_key" ON "public"."AffiliateReferral"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "AffiliateReferral_token_key" ON "public"."AffiliateReferral"("token");

-- CreateIndex
CREATE INDEX "AffiliateReferral_affiliateId_createdAt_idx" ON "public"."AffiliateReferral"("affiliateId", "createdAt");

-- CreateIndex
CREATE INDEX "AffiliateReferral_email_idx" ON "public"."AffiliateReferral"("email");

-- CreateIndex
CREATE UNIQUE INDEX "AffiliateCommission_bailId_key" ON "public"."AffiliateCommission"("bailId");

-- CreateIndex
CREATE INDEX "AffiliateCommission_affiliateId_status_idx" ON "public"."AffiliateCommission"("affiliateId", "status");

-- CreateIndex
CREATE INDEX "AffiliateCommission_withdrawalId_idx" ON "public"."AffiliateCommission"("withdrawalId");

-- CreateIndex
CREATE INDEX "AffiliateWithdrawal_affiliateId_createdAt_idx" ON "public"."AffiliateWithdrawal"("affiliateId", "createdAt");

-- CreateIndex
CREATE INDEX "AffiliateWithdrawal_status_idx" ON "public"."AffiliateWithdrawal"("status");

-- CreateIndex
CREATE INDEX "AffiliateLog_affiliateId_createdAt_idx" ON "public"."AffiliateLog"("affiliateId", "createdAt");

-- CreateIndex
CREATE INDEX "Prospect_email_idx" ON "public"."Prospect"("email");

-- CreateIndex
CREATE INDEX "Prospect_siret_idx" ON "public"."Prospect"("siret");

-- CreateIndex
CREATE INDEX "Prospect_createdAt_idx" ON "public"."Prospect"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProspectEvent_messageId_key" ON "public"."ProspectEvent"("messageId");

-- CreateIndex
CREATE INDEX "ProspectEvent_prospectId_createdAt_idx" ON "public"."ProspectEvent"("prospectId", "createdAt");

-- CreateIndex
CREATE INDEX "ProspectRecipient_prospectId_idx" ON "public"."ProspectRecipient"("prospectId");

-- CreateIndex
CREATE INDEX "ProspectRecipient_state_next_idx" ON "public"."ProspectRecipient"("state", "next");

-- CreateIndex
CREATE INDEX "ProspectBlocked_email_idx" ON "public"."ProspectBlocked"("email");

-- AddForeignKey
ALTER TABLE "public"."Affiliate" ADD CONSTRAINT "Affiliate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AffiliateReferral" ADD CONSTRAINT "AffiliateReferral_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES "public"."Affiliate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AffiliateReferral" ADD CONSTRAINT "AffiliateReferral_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AffiliateLinkOpen" ADD CONSTRAINT "AffiliateLinkOpen_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES "public"."Affiliate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AffiliateCommission" ADD CONSTRAINT "AffiliateCommission_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES "public"."Affiliate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AffiliateCommission" ADD CONSTRAINT "AffiliateCommission_referralId_fkey" FOREIGN KEY ("referralId") REFERENCES "public"."AffiliateReferral"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AffiliateCommission" ADD CONSTRAINT "AffiliateCommission_bailId_fkey" FOREIGN KEY ("bailId") REFERENCES "public"."Bail"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AffiliateCommission" ADD CONSTRAINT "AffiliateCommission_withdrawalId_fkey" FOREIGN KEY ("withdrawalId") REFERENCES "public"."AffiliateWithdrawal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AffiliateWithdrawal" ADD CONSTRAINT "AffiliateWithdrawal_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES "public"."Affiliate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AffiliateLog" ADD CONSTRAINT "AffiliateLog_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES "public"."Affiliate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ProspectEvent" ADD CONSTRAINT "ProspectEvent_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "public"."Prospect"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ProspectRecipient" ADD CONSTRAINT "ProspectRecipient_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "public"."ProspectCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

