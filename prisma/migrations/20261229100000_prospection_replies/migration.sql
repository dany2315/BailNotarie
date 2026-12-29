-- Prospection : réponses reçues par e-mail (Resend) et copie vers une boîte habituelle.
-- Ajouts seulement : aucune donnée existante n'est lue ni modifiée.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PROSPECT_REPLIED';
ALTER TABLE "ProspectEvent" ADD COLUMN IF NOT EXISTS "meta" JSONB;
ALTER TABLE "ProspectionSettings" ADD COLUMN IF NOT EXISTS "replyCopy" TEXT NOT NULL DEFAULT '';
