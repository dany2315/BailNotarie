-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "public"."NotificationType" ADD VALUE 'PAYMENT_RECEIVED';
ALTER TYPE "public"."NotificationType" ADD VALUE 'PAYMENT_FAILED';
ALTER TYPE "public"."NotificationType" ADD VALUE 'PAYMENT_OVERDUE';
ALTER TYPE "public"."NotificationType" ADD VALUE 'INTAKE_NOT_OPENED';
ALTER TYPE "public"."NotificationType" ADD VALUE 'INTAKE_STARTED_NOT_SUBMITTED';
ALTER TYPE "public"."NotificationType" ADD VALUE 'COMPLEMENT_NO_ANSWER';
ALTER TYPE "public"."NotificationType" ADD VALUE 'DOSSIER_STALLED';
ALTER TYPE "public"."NotificationType" ADD VALUE 'NOTAIRE_STALLED';
ALTER TYPE "public"."NotificationType" ADD VALUE 'CHAT_UNANSWERED';
ALTER TYPE "public"."NotificationType" ADD VALUE 'CONTACT_REQUEST';
ALTER TYPE "public"."NotificationType" ADD VALUE 'BLOG_COMMENT';

-- AlterTable
ALTER TABLE "public"."Notification" ADD COLUMN     "claimedAt" TIMESTAMP(3),
ADD COLUMN     "claimedById" TEXT,
ADD COLUMN     "claimedByName" TEXT,
ADD COLUMN     "eventKey" TEXT,
ADD COLUMN     "level" TEXT,
ADD COLUMN     "pushedAt" TIMESTAMP(3),
ADD COLUMN     "resolvedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "public"."PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "deviceLabel" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSuccessAt" TIMESTAMP(3),
    "failureCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."NotificationPreference" (
    "userId" TEXT NOT NULL,
    "money" BOOLEAN NOT NULL DEFAULT true,
    "clients" BOOLEAN NOT NULL DEFAULT true,
    "notaire" BOOLEAN NOT NULL DEFAULT true,
    "site" BOOLEAN NOT NULL DEFAULT true,
    "colleagues" TEXT NOT NULL DEFAULT 'CLOCHE',
    "quietHours" BOOLEAN NOT NULL DEFAULT true,
    "quietStart" INTEGER NOT NULL DEFAULT 1200,
    "quietEnd" INTEGER NOT NULL DEFAULT 480,
    "morningDigest" BOOLEAN NOT NULL DEFAULT true,
    "lastDigestAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "public"."PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_idx" ON "public"."PushSubscription"("userId");

-- CreateIndex
CREATE INDEX "Notification_eventKey_idx" ON "public"."Notification"("eventKey");

-- CreateIndex
CREATE INDEX "Notification_recipientId_resolvedAt_idx" ON "public"."Notification"("recipientId", "resolvedAt");

-- AddForeignKey
ALTER TABLE "public"."PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Notifications déjà en base : elles ne remplissent pas l'onglet « À faire » (elles restent visibles dans « Tout »).
-- Seules les nouvelles colonnes sont écrites ; aucune donnée existante n'est modifiée.
UPDATE "public"."Notification" SET "resolvedAt" = "createdAt", "eventKey" = "id" WHERE "resolvedAt" IS NULL;
