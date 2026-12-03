-- Réponses du propriétaire qui disent quels diagnostics sont exigés pour le bien : installation électrique
-- de plus de 15 ans, installation de gaz (et de plus de 15 ans), logement construit avant 1949, permis de
-- construire du local d'avant juillet 1997, avec la date et l'auteur de la réponse.
-- Additive : colonnes facultatives, vides pour les biens existants ; aucune donnée n'est modifiée.

-- AlterTable
ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "electricityOver15Years" BOOLEAN;
ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "hasGasInstallation" BOOLEAN;
ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "gasOver15Years" BOOLEAN;
ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "builtBefore1949" BOOLEAN;
ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "permitBefore1997" BOOLEAN;
ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "installationsDeclaredAt" TIMESTAMP(3);
ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "installationsDeclaredBy" TEXT;
