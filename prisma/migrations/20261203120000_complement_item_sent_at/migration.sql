-- Repère « envoyé à l'équipe » par ligne de demande : tant qu'il est vide, l'équipe et le notaire ne voient
-- pas ce que le client a déposé ou répondu.
ALTER TABLE "ComplementRequestItem" ADD COLUMN IF NOT EXISTS "sentAt" TIMESTAMP(3);

-- Lignes déjà fournies d'une demande envoyée (ou close) : elles ont été envoyées avec la demande.
-- Les demandes encore ouvertes restent sans repère : rien n'y a été envoyé depuis leur (ré)ouverture.
UPDATE "ComplementRequestItem" AS item
SET "sentAt" = COALESCE(request."submittedAt", item."providedAt")
FROM "ComplementRequest" AS request
WHERE item."requestId" = request."id"
  AND item."providedAt" IS NOT NULL
  AND item."sentAt" IS NULL
  AND request."status" <> 'OPEN';
