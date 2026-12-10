-- Retours de Resend par adresse e-mail (remis, rejeté…) et notification « Adresse e-mail rejetée ».
-- Ajouts seulement : aucune donnée existante n'est modifiée.

-- AlterEnum
ALTER TYPE "public"."NotificationType" ADD VALUE 'EMAIL_BOUNCED';

-- CreateEnum
CREATE TYPE "public"."EmailDeliveryStatus" AS ENUM ('DELIVERED', 'BOUNCED', 'SOFT_BOUNCED', 'COMPLAINED');

-- CreateTable
CREATE TABLE "public"."EmailAddressStatus" (
    "email" TEXT NOT NULL,
    "status" "public"."EmailDeliveryStatus" NOT NULL,
    "eventAt" TIMESTAMP(3) NOT NULL,
    "detail" TEXT,
    "subject" TEXT,
    "resendEmailId" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "bouncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailAddressStatus_pkey" PRIMARY KEY ("email")
);
