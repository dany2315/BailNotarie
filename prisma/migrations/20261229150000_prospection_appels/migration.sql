-- Prospection : appels dans les campagnes et numéro de téléphone BailNotarie.
-- Ajouts seulement : cinq textes de départ, une campagne en préparation (sans destinataire, rien ne part) et un type d'alerte,
-- et une table des appels reçus.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PROSPECT_CALL_MISSED';

CREATE TABLE IF NOT EXISTS "PhoneCall" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "phone" TEXT NOT NULL,
  "name" TEXT,
  "company" TEXT,
  "href" TEXT,
  "prospectId" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "answeredAt" TIMESTAMP(3),
  "endedAt" TIMESTAMP(3)
);
CREATE INDEX IF NOT EXISTS "PhoneCall_startedAt_idx" ON "PhoneCall"("startedAt");

INSERT INTO "ProspectTemplate" ("id", "kind", "name", "subject", "body", "createdAt", "updatedAt") VALUES
('parcours1', 'email', 'Parcours, jour 1', 'Vos locations et les loyers impayés', 'Bonjour {{prenom}},

Est-ce que {{societe}} s''occupe de locations pour des propriétaires ?

Si oui, j''ai quelque chose de simple à leur proposer : signer leur bail chez un notaire, en préparant tout en ligne. En cas de loyers impayés, ce bail permet d''agir pour les récupérer sans attendre un jugement.

Vous recommandez, nous préparons le dossier et le notaire s''occupe de l''acte. {{societe}} touche 15 € par bail d''habitation signé, et 25 € par bail commercial.

Est-ce que je peux vous appeler cinq minutes dans les prochains jours ? Répondez-moi simplement avec un horaire.', CURRENT_TIMESTAMP + INTERVAL '0 milliseconds', CURRENT_TIMESTAMP),
('appel1', 'appel', 'Script, premier appel', '', 'Au standard
Bonjour, je cherche la personne qui s''occupe des locations. C''est au sujet du bail notarié pour vos propriétaires. Comment s''appelle-t-elle, et quand est-elle joignable ?

Ouverture
Bonjour {{prenom}}, {{expediteur}} de BailNotarie. Je vous ai écrit au sujet de vos locations. Vous avez une minute ?

Deux questions
Vous signez à peu près combien de baux par mois ?
Et vos propriétaires, est-ce qu''ils vous parlent des loyers impayés ?

La proposition
Avec un bail signé chez le notaire, si le locataire ne paie plus, le propriétaire peut faire récupérer les loyers par un commissaire de justice sans attendre un jugement. Nous préparons tout en ligne avec lui et le notaire fait l''acte. Vous, vous envoyez juste un lien. Et vous touchez 15 € par bail d''habitation signé, 25 € pour un commercial.

Conclure
Vous avez un propriétaire qui va signer bientôt ? On ouvre votre compte maintenant, ça prend deux minutes avec votre SIRET, et on lui envoie le lien ensemble.', CURRENT_TIMESTAMP + INTERVAL '1 milliseconds', CURRENT_TIMESTAMP),
('parcours2', 'email', 'Parcours, après un appel sans réponse', 'Vos locations et les loyers impayés', 'Bonjour {{prenom}},

J''ai essayé de vous joindre par téléphone, sans succès. Voici donc l''essentiel, en trois étapes :

1. Vous envoyez votre lien à un propriétaire.
2. Il prépare son bail en ligne, et nous l''accompagnons.
3. Le bail est signé : votre commission s''affiche dans votre espace.

Vous n''avez aucun dossier à remplir. L''inscription est gratuite et sans engagement :

{{lien_inscription}}

Avez-vous un propriétaire qui signe un bail ce mois-ci ? Je peux regarder son cas avec vous.', CURRENT_TIMESTAMP + INTERVAL '2 milliseconds', CURRENT_TIMESTAMP),
('appel2', 'appel', 'Script, deuxième appel', '', 'Ouverture
Bonjour {{prenom}}, {{expediteur}} de BailNotarie. J''ai essayé de vous joindre il y a quelques jours, et je vous ai envoyé un e-mail sur le bail notarié. Je vous dérange ?

La question
Est-ce que vous avez un propriétaire qui signe un bail en ce moment ?

La proposition
Son bail se prépare en ligne et se signe chez le notaire. Si le locataire ne paie plus, il peut agir sans attendre un jugement. Vous envoyez un lien, nous faisons le reste, et vous touchez 15 € par bail d''habitation signé, 25 € pour un commercial.

Conclure
On ouvre votre compte maintenant ? Il me faut votre SIRET, ça prend deux minutes.

Message vocal
Bonjour {{prenom}}, {{expediteur}} de BailNotarie. Je vous appelle au sujet du bail notarié pour vos propriétaires. Vous pouvez me rappeler à ce numéro ou répondre à mon e-mail. Bonne journée.', CURRENT_TIMESTAMP + INTERVAL '3 milliseconds', CURRENT_TIMESTAMP),
('parcours3', 'email', 'Parcours, dernier e-mail', 'Je m''arrête là', 'Bonjour {{prenom}},

Je ne veux pas vous déranger : c''est mon dernier message.

Le jour où un propriétaire vous parle de loyers impayés, pensez au bail notarié. Votre compte s''ouvre ici :

{{lien_inscription}}

Et si une autre personne s''occupe des locations chez {{societe}}, pouvez-vous me donner son nom ?', CURRENT_TIMESTAMP + INTERVAL '4 milliseconds', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "ProspectDraft" ("id", "day", "data", "createdAt", "updatedAt") VALUES
('parcours-appels', to_char(CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD'), '{"step":0,"ids":null,"name":"Parcours e-mails et appels","messages":[{"templateId":"parcours1","subject":"Vos locations et les loyers impayés","body":"Bonjour {{prenom}},\n\nEst-ce que {{societe}} s''occupe de locations pour des propriétaires ?\n\nSi oui, j''ai quelque chose de simple à leur proposer : signer leur bail chez un notaire, en préparant tout en ligne. En cas de loyers impayés, ce bail permet d''agir pour les récupérer sans attendre un jugement.\n\nVous recommandez, nous préparons le dossier et le notaire s''occupe de l''acte. {{societe}} touche 15 € par bail d''habitation signé, et 25 € par bail commercial.\n\nEst-ce que je peux vous appeler cinq minutes dans les prochains jours ? Répondez-moi simplement avec un horaire.","delay":0},{"templateId":"appel1","subject":"","body":"Au standard\nBonjour, je cherche la personne qui s''occupe des locations. C''est au sujet du bail notarié pour vos propriétaires. Comment s''appelle-t-elle, et quand est-elle joignable ?\n\nOuverture\nBonjour {{prenom}}, {{expediteur}} de BailNotarie. Je vous ai écrit au sujet de vos locations. Vous avez une minute ?\n\nDeux questions\nVous signez à peu près combien de baux par mois ?\nEt vos propriétaires, est-ce qu''ils vous parlent des loyers impayés ?\n\nLa proposition\nAvec un bail signé chez le notaire, si le locataire ne paie plus, le propriétaire peut faire récupérer les loyers par un commissaire de justice sans attendre un jugement. Nous préparons tout en ligne avec lui et le notaire fait l''acte. Vous, vous envoyez juste un lien. Et vous touchez 15 € par bail d''habitation signé, 25 € pour un commercial.\n\nConclure\nVous avez un propriétaire qui va signer bientôt ? On ouvre votre compte maintenant, ça prend deux minutes avec votre SIRET, et on lui envoie le lien ensemble.","delay":1,"kind":"appel"},{"templateId":"parcours2","subject":"Vos locations et les loyers impayés","body":"Bonjour {{prenom}},\n\nJ''ai essayé de vous joindre par téléphone, sans succès. Voici donc l''essentiel, en trois étapes :\n\n1. Vous envoyez votre lien à un propriétaire.\n2. Il prépare son bail en ligne, et nous l''accompagnons.\n3. Le bail est signé : votre commission s''affiche dans votre espace.\n\nVous n''avez aucun dossier à remplir. L''inscription est gratuite et sans engagement :\n\n{{lien_inscription}}\n\nAvez-vous un propriétaire qui signe un bail ce mois-ci ? Je peux regarder son cas avec vous.","delay":0},{"templateId":"appel2","subject":"","body":"Ouverture\nBonjour {{prenom}}, {{expediteur}} de BailNotarie. J''ai essayé de vous joindre il y a quelques jours, et je vous ai envoyé un e-mail sur le bail notarié. Je vous dérange ?\n\nLa question\nEst-ce que vous avez un propriétaire qui signe un bail en ce moment ?\n\nLa proposition\nSon bail se prépare en ligne et se signe chez le notaire. Si le locataire ne paie plus, il peut agir sans attendre un jugement. Vous envoyez un lien, nous faisons le reste, et vous touchez 15 € par bail d''habitation signé, 25 € pour un commercial.\n\nConclure\nOn ouvre votre compte maintenant ? Il me faut votre SIRET, ça prend deux minutes.\n\nMessage vocal\nBonjour {{prenom}}, {{expediteur}} de BailNotarie. Je vous appelle au sujet du bail notarié pour vos propriétaires. Vous pouvez me rappeler à ce numéro ou répondre à mon e-mail. Bonne journée.","delay":3,"kind":"appel"},{"templateId":"parcours3","subject":"Je m''arrête là","body":"Bonjour {{prenom}},\n\nJe ne veux pas vous déranger : c''est mon dernier message.\n\nLe jour où un propriétaire vous parle de loyers impayés, pensez au bail notarié. Votre compte s''ouvre ici :\n\n{{lien_inscription}}\n\nEt si une autre personne s''occupe des locations chez {{societe}}, pouvez-vous me donner son nom ?","delay":2}]}'::jsonb, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
