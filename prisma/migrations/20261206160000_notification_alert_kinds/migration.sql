-- Choix ligne par ligne des alertes de l'équipe (ajout seul : les réglages existants ne changent pas).
ALTER TABLE "public"."NotificationPreference" ADD COLUMN "alertKinds" JSONB NOT NULL DEFAULT '{}';
