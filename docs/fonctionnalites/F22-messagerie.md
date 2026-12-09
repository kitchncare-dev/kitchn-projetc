# F22 : Messagerie liée à une demande

- **Statut** : en cours (API et écrans R03, T13 faits ; analyse antivirus des photos et accès administratif pour les litiges à faire)
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-09)
- **Dépend de** : F14 (affectation), F12 (notifications), F08 (fichiers)
- **Utilisée par / prévue pour** : F24 (litiges : l'administration lira la conversation d'une demande contestée, avec motif et audit)

## Objectif
Dès qu'un technicien accepte une demande, le restaurateur et le technicien échangent par écrit dans la page de la demande (R03) et de la mission (T13) : accès, horaire, précisions sur la panne, photos. La conversation reste consultable après la clôture, en lecture seule : elle sert de trace en cas de litige.

## Règles métier
Décisions du propriétaire (2026-12-09) :
- **Participants** : toute l'équipe cliente qui voit la demande (permission `request.read` dans le périmètre de ses établissements) lit la conversation, et écrit avec `message.send` ; côté technicien, l'organisation du technicien affecté (`assignment.read`, `message.send`). Chaque message porte le prénom de son auteur, figé à l'envoi.
- **Ouverture et fermeture** : la conversation s'ouvre à l'acceptation (affectation `ACTIVE`) et passe en **lecture seule** quand l'affectation se termine : clôture de la demande (F16) ou désistement. Avant l'acceptation, aucun message (`409 conversation_closed`).
- **Contenu** : texte de 2 000 caractères au plus, une photo (image JPEG, PNG, WebP ou HEIC, 10 Mo au plus, ADR 0008), ou les deux. Message vide refusé (`422 message_empty`).
- **Jamais modifié ni supprimé** : ni par l'API (aucune route), ni en base (`app_runtime` n'a que `SELECT, INSERT`).

Choix techniques provisoires (à confirmer par le propriétaire, `regles-a-valider.md`, R23) :
- 50 photos au plus par conversation (`409 too_many_photos`) ; 300 messages les plus récents renvoyés (`total` donne le nombre réel).
- **Notification** au côté qui n'a pas écrit, dans le centre (F12, type `message.created`, sans e-mail) : au créateur de la demande pour un message du technicien, au technicien affecté pour un message du client. **Une seule notification par conversation et par destinataire toutes les 10 minutes** (clé de dédoublonnage), pour ne pas inonder le centre pendant un échange.
- Pas de temps réel : la page relit la conversation **toutes les 5 secondes** tant qu'elle est visible et la conversation ouverte. Écart à l'ADR 0003 (Socket.IO prévu, pas encore en place : son câblage touche l'infrastructure, réservée aux humains) ; la relecture pourra être remplacée par un événement Socket.IO sans changer l'API.
- Changement de technicien : chaque message est rattaché à son affectation. Le client voit tous les messages de la demande ; un technicien ne voit que ceux de ses affectations.

## Données concernées
Table `service_request_messages` et fonction `app.message_file_ids()` (`../architecture/modele-donnees.md`, F22) ; fichiers (`files`) de l'organisation de l'auteur ; notifications (`notifications`).

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| GET | `/v1/service-requests/{id}/messages` | Conversation (restaurateur) : `open`, `allowed_actions` (`send_message`), `items`, `total` | faite |
| POST | `/v1/service-requests/{id}/messages` | Écrire au technicien : JSON `{ body }` ou multipart (`body`, `file`), `Idempotency-Key` | faite |
| GET | `/v1/service-requests/{id}/messages/{messageId}/photo` | Lien temporaire (5 minutes) vers la photo d'un message | faite |
| GET | `/v1/assignments/{id}/messages` | Conversation (technicien), lisible après la clôture | faite |
| POST | `/v1/assignments/{id}/messages` | Écrire au restaurateur | faite |
| GET | `/v1/assignments/{id}/messages/{messageId}/photo` | Lien temporaire vers la photo d'un message | faite |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| R03, bloc « Messages » (après le devis, avant le résumé) | `/demandes/{id}#conversation` | oui : squelette de la page, « Aucun message pour l'instant », « Messages indisponibles pour le moment » (première lecture) et « Nouveaux messages indisponibles » (relecture) avec Réessayer, message affiché à l'envoi |
| T13, bloc « Messages » (en fin de page, après les blocs du déroulé) ; mission terminée : messages en lecture seule sous le compte rendu | `/technicien/affectations/{id}#conversation` | oui, idem |

Composant commun `apps/web/components/messages/conversation.tsx`. L'envoi se confirme en ligne (il prévient l'autre côté, ADR 0013) : le message apparaît aussitôt, « Envoi… », puis « Non envoyé » avec Réessayer (même clé `Idempotency-Key`) ou Supprimer. Hors ligne : « Envoyer » inactif. Photos : miniature ouverte dans un nouvel onglet, servie par `/bff/…/messages/{messageId}` (renvoi vers le lien temporaire).

## Critères d'acceptation
- [x] Avant l'acceptation, la conversation est fermée et l'envoi refusé (`messages.e2e-spec.ts`).
- [x] Pendant l'affectation, les deux côtés écrivent (texte, photo, les deux) et lisent la même conversation, dans l'ordre ; photo d'un côté lisible par l'autre.
- [x] Message vide, fichier autre qu'une image ou texte trop long refusés.
- [x] Une notification pour l'autre côté, regroupée sur 10 minutes.
- [x] Une autre organisation (client ou technicien) ne lit ni n'écrit, ni par l'API ni en base ; personne n'écrit pour l'autre côté.
- [x] Aucun message modifiable ni supprimable en base.
- [x] Après la clôture : lecture seule pour les deux côtés, photos toujours lisibles.
- [x] Écrans vérifiés à 360 px et 1 440 px (envoi, réponse relue, photo, échec et nouvel essai, hors ligne, lecture seule, vide).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- **F24** : route d'administration `GET /v1/admin/service-requests/{id}/messages` (motif, audit), lecture dans un contexte système ou par une politique RLS dédiée aux administrateurs ; rien n'est à changer dans la table.
- **Non lus** : une table de dernière lecture par utilisateur et par affectation permettrait un compteur ; non fait.
- **Antivirus** (ADR 0008) : les photos sont partagées entre organisations, comme celles de F16 ; l'analyse reste à faire.
- **Temps réel** : quand Socket.IO sera en place, émettre un événement à chaque message et supprimer la relecture périodique.
