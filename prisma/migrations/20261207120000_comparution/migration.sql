-- Comparution de l'acte (espace notaire) : ajout de deux tables, aucune donnée existante modifiée.

-- Valeurs saisies par le notaire, par personne ou par client
CREATE TABLE "public"."ComparutionFacts" (
    "id" TEXT NOT NULL,
    "personId" TEXT,
    "clientId" TEXT,
    "values" JSONB NOT NULL DEFAULT '{}',
    "updatedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ComparutionFacts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ComparutionFacts_personId_key" ON "public"."ComparutionFacts"("personId");
CREATE UNIQUE INDEX "ComparutionFacts_clientId_key" ON "public"."ComparutionFacts"("clientId");

ALTER TABLE "public"."ComparutionFacts" ADD CONSTRAINT "ComparutionFacts_personId_fkey" FOREIGN KEY ("personId") REFERENCES "public"."Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."ComparutionFacts" ADD CONSTRAINT "ComparutionFacts_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Lectures des pièces par l'IA
CREATE TABLE "public"."ComparutionAnalysis" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "bailId" TEXT,
    "documentIds" TEXT[],
    "status" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "extracted" JSONB,
    "error" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "costUsd" DOUBLE PRECISION,
    "durationMs" INTEGER,
    "createdById" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "ComparutionAnalysis_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ComparutionAnalysis_clientId_createdAt_idx" ON "public"."ComparutionAnalysis"("clientId", "createdAt");

ALTER TABLE "public"."ComparutionAnalysis" ADD CONSTRAINT "ComparutionAnalysis_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
