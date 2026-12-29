-- Prospection : rendez-vous téléphonique. Ajouts seulement : une colonne vide et un type d'alerte.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PROSPECT_CALL_DUE';
ALTER TABLE "Prospect" ADD COLUMN IF NOT EXISTS "heure" TEXT;
