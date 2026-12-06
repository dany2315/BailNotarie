-- Heures calmes par appareil (ajout seul : les appareils existants n'en ont pas, comme le défaut de l'application).
ALTER TABLE "public"."PushSubscription" ADD COLUMN "quietHours" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "quietStart" INTEGER NOT NULL DEFAULT 1200,
ADD COLUMN "quietEnd" INTEGER NOT NULL DEFAULT 480;
