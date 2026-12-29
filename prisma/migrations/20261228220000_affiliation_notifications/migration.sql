-- Affiliation : deux nouvelles notifications d'équipe (retrait demandé, inscription ou commission à vérifier).
-- Ajout de valeurs seulement : aucune donnée existante n'est lue ni modifiée.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'AFFILIATE_WITHDRAWAL_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'AFFILIATE_TO_REVIEW';
