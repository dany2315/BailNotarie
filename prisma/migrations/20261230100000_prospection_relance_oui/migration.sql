-- Prospection : la relance proposée une semaine après un oui, modifiable dans Modèles.
-- Ajout d'une ligne seulement : aucune donnée existante n'est lue ni modifiée.
INSERT INTO "ProspectTemplate" ("id", "kind", "name", "subject", "body", "createdAt", "updatedAt") VALUES
('relance_oui', 'email', 'Relance, une semaine après un oui', 'Votre compte BailNotarie Pro vous attend', 'Bonjour {{prenom}},

Nous avons échangé sur le bail notarié pour vos propriétaires, et votre compte n''est pas encore créé.

Vous l''ouvrez ici, en deux minutes, avec votre SIRET :

{{lien_inscription}}

Ensuite, vous envoyez votre lien à un propriétaire, et nous préparons son bail avec lui. Vous touchez 15 € par bail d''habitation signé, et 25 € par bail commercial.

Quelque chose vous bloque ? Répondez à cet e-mail, je vous aide.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
