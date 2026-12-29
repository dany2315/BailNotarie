-- Prospection : le récap envoyé à une personne intéressée, modifiable dans Modèles.
-- Ajout d'une ligne seulement : aucune donnée existante n'est lue ni modifiée.
INSERT INTO "ProspectTemplate" ("id", "kind", "name", "subject", "body", "createdAt", "updatedAt") VALUES
('recap', 'email', 'Récap, après un oui', 'Votre compte BailNotarie Pro', 'Bonjour {{prenom}},

Merci pour notre échange. Voici l''essentiel :

1. Vous envoyez votre lien à un propriétaire qui met son bien en location.
2. Il prépare son bail en ligne, et nous l''accompagnons jusqu''au notaire.
3. Le bail est signé : votre commission s''affiche dans votre espace.

Vous touchez 15 € par bail d''habitation signé, puis 20 € dès le 11e, et 25 € par bail commercial. Vous n''avez aucun dossier à remplir.

Pour commencer, créez votre compte ici. Il vous faut votre SIRET, et cela prend deux minutes :

{{lien_inscription}}

L''inscription est gratuite et sans engagement. Une question ? Répondez à cet e-mail.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
