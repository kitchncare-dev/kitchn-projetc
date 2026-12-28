# F22 : Messagerie liée à une demande

- **Statut** : en cours (API et écrans R03, T13 faits ; mise en service de l'antivirus des photos HEIC (ADR 0028) et accès administratif pour les litiges à faire)
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-09)
- **Dépend de** : F14 (affectation), F12 (notifications), F08 (fichiers)
- **Utilisée par / prévue pour** : F24 (litiges : l'administration lira la conversation d'une demande contestée, avec motif et audit)

## Objectif
Dès qu'un technicien accepte une demande, le restaurateur et le technicien échangent par écrit dans la page de la demande (R03) et de la mission (T13) : accès, horaire, précisions sur la panne, photos. La conversation **reste ouverte après la clôture** (le restaurateur peut encore poser ses questions) et sert de trace en cas de litige. Les coordonnées (liens, e-mails, numéros de téléphone) sont refusées automatiquement.

## Règles métier
Décisions du propriétaire (2026-12-09) :
- **Participants** : toute l'équipe cliente qui voit la demande (permission `request.read` dans le périmètre de ses établissements) lit la conversation, et écrit avec `message.send` ; côté technicien, l'organisation du technicien affecté (`assignment.read`, `message.send`). Chaque message porte le prénom de son auteur, figé à l'envoi.
- **Ouverture et fermeture** : la conversation s'ouvre à l'acceptation (affectation `ACTIVE`) et **reste ouverte après la clôture** (affectation `COMPLETED`, décision du propriétaire du 2026-12-10 : le restaurateur peut poser des questions après l'intervention ; les notifications de message continuent). Elle passe en **lecture seule** seulement après un désistement (`ENDED`). Avant l'acceptation, aucun message (`409 conversation_closed`). Après la clôture, la demande n'est plus lisible par le technicien : le destinataire de ses notifications (créateur de la demande) est lu par la fonction `app.completed_assignment_request_creator()`.
- **Modération automatique** (2026-12-10, à la demande du propriétaire) : un texte qui contient un lien (`http`, `www.`, nom de domaine), une adresse e-mail (y compris « (at) », « arobase »), un numéro de téléphone (français : `06 12 34 56 78`, `+33`, `0033` ; international : `+xx…`) ou une application de messagerie (WhatsApp, Telegram, Snapchat, Messenger) est **refusé** (`422 message_contact_details`, message qui dit ce qui est interdit) : l'auteur reformule, rien n'est masqué en silence. Montants, heures, dates et références de pièces passent (`message-rules.ts`, testé). Limite : le contenu des **photos** n'est pas analysé (une carte de visite photographiée passe).
- **Coordonnées déguisées** (2026-12-25, à la demande du propriétaire ; `spoken-phone.ts`) : le filtre lit les nombres français comme on les dit (« quatre vingt dix », « septante »), en lettres, en chiffres ou mêlés, collés, sur plusieurs lignes, avec les fautes courantes (« zeros 6 cinquante cinque 4 vingt dis… »), un « o » pour zéro et les chiffres décorés. Sont aussi refusés : « jean arobase gmail », « monsite point fr », WhatsApp mal orthographié, Instagram, Facebook, Viber et Skype. Une date suivie d'une heure n'est plus prise pour un numéro. Lecture sur place, sans service externe. **Limites** : un numéro incomplet ou visible sur une photo n'est pas détecté.
- **Numéro découpé en plusieurs messages** (2026-12-25, règle du propriétaire) : le premier bloc (« 06 12 ») part ; un message suivant qui poursuit le numéro est **retenu 30 secondes** (`message_holds`), vu de son auteur seul (`held`, `held_until`), ni compté ni notifié. Si un message complète les 10 chiffres, il est refusé (`422 message_contact_details`) et les messages retenus ne partent jamais ; sinon le worker les envoie à l'échéance (passage toutes les 10 s, file `messages`). Sont relus les 20 derniers messages de la personne dans la conversation, sur 30 minutes ; ceux sans rapport, entre deux, sont ignorés. Une photo part tout de suite, sa légende attend. Texte effacé dès la fin de l'attente. **Morceaux déjà partis** (décision du propriétaire, 2026-12-25) : si un message complète le numéro plus tard, ceux que personne n'a encore lus de l'autre côté sont **retirés** des deux écrans (`withdrawn_at`, liste `withdrawn`), avec la notification qui les citait ; lus, ils restent. Une photo n'est jamais retirée. Le texte retiré reste en base, invisible, comme trace en cas de litige. **Limites** : un premier bloc long (« 06 12 34 56 ») part en entier ; un numéro étalé sur plus de 30 minutes n'est pas reconnu ; un nombre ordinaire écrit après un « 06 12 » peut attendre 30 secondes. Attente de 30 secondes décidée par le propriétaire (2026-12-25), pour garder une messagerie instantanée.
- **Contenu** : texte de 2 000 caractères au plus, une photo (image JPEG, PNG, WebP ou HEIC, 10 Mo au plus, ADR 0008), ou les deux. Message vide refusé (`422 message_empty`).
- **Jamais modifié ni supprimé** : ni par l'API (aucune route), ni en base (`app_runtime` n'a que `SELECT, INSERT`).

Choix techniques provisoires (à confirmer par le propriétaire, `regles-a-valider.md`, R23) :
- **Vidéos (2026-12-21, ADR 0026, acceptée le 2026-12-22)** : 45 secondes (au-delà, seules les premières secondes partent, annoncé avant l'envoi), 500 Mo, **10 par conversation** (`409 too_many_videos`), avec un texte facultatif. Envoi direct au stockage (`POST …/messages/videos`, puis `…/videos/{fileId}/complete`) ; le message est créé tout de suite, la vidéo apparaît « en préparation » puis lisible quelques minutes plus tard (relecture de la conversation). Une vidéo préparée par un côté ne peut pas être envoyée par l'autre. Le champ `photo` du message porte `status`, `duration_ms` et `has_poster`.
- 50 photos au plus par conversation (`409 too_many_photos`) ; 300 messages les plus récents renvoyés (`total` donne le nombre réel).
- **Notification** au côté qui n'a pas écrit, dans le centre (F12, type `message.created`, sans e-mail) : au créateur de la demande pour un message du technicien, au technicien affecté pour un message du client. **Une seule notification par conversation et par destinataire toutes les 10 minutes** (clé de dédoublonnage), pour ne pas inonder le centre pendant un échange.
- Temps réel (2026-12-25, ADR 0027) : un message est annoncé aux deux côtés et relu aussitôt. Temps réel éteint ou indisponible : seuls les **nouveaux messages** sont relus, toutes les 5 secondes pendant un échange, puis jusqu'à 15 secondes quand rien n'arrive.
- **Non lus** (décision du propriétaire, 2026-12-10) : un message est lu quand la personne a la **messagerie ouverte** à l'écran, pas quand elle est seulement sur la page de la demande ou de la mission. La lecture est enregistrée par l'API (`message_reads`), par personne : même compteur sur tous les appareils. Le compteur (`unread_count`) ne compte que les messages de l'autre côté.
- **Repère « Nouveau »** (demande du propriétaire, 2026-12-25) : la messagerie s'ouvre sur le premier message non lu, sous une ligne « Nouveau » placée au milieu de l'écran ; sans non lu, en bas. Un message reçu pendant qu'on lit plus haut affiche le bouton « Nouveau message », qui y mène. Messages et photos sont préchargés à leur annonce, jamais les vidéos (ADR 0027).
- Changement de technicien : chaque message est rattaché à son affectation. Le client voit tous les messages de la demande ; un technicien ne voit que ceux de ses affectations.

## Données concernées
Tables `service_request_messages`, `message_reads` (dernière lecture) et fonction `app.message_file_ids()` (`../architecture/modele-donnees.md`, F22) ; fichiers (`files`) de l'organisation de l'auteur ; notifications (`notifications`).

- **Rétention (2026-12-21, ADR 0025)** : les photos des messages sont effacées du stockage 7 jours après la clôture ou l'annulation de la demande (ou 7 jours après leur envoi s'il est plus tardif) ; la fiche reste, le téléchargement répond 410 `media_expired` et l'API renvoie `expired: true`. Tâche `media-retention` du worker, chaque nuit.

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| GET | `/v1/service-requests/{id}/messages` | Conversation (restaurateur) : `open`, `allowed_actions` (`send_message`), `items`, `total`, `unread_count` | faite |
| POST | `/v1/service-requests/{id}/messages/read` | Conversation lue (messagerie ouverte) : `204` | faite (2026-12-10) |
| POST | `/v1/assignments/{id}/messages/read` | Conversation lue par le technicien : `204` | faite (2026-12-10) |
| POST | `/v1/service-requests/{id}/messages` | Écrire au technicien : JSON `{ body }` ou multipart (`body`, `file`), `Idempotency-Key` | faite |
| GET | `/v1/service-requests/{id}/messages/{messageId}/photo` | Lien temporaire (5 minutes) vers la photo d'un message | faite |
| GET | `/v1/assignments/{id}/messages` | Conversation (technicien), ouverte après la clôture | faite |
| POST | `/v1/assignments/{id}/messages` | Écrire au restaurateur | faite |
| GET | `/v1/assignments/{id}/messages/{messageId}/photo` | Lien temporaire vers la photo d'un message | faite |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| R03, ligne « Messages » avec pastille du nombre de non lus (après le suivi) ; messagerie en plein écran | `/demandes/{id}#conversation` | oui : squelette de la page, « Aucun message pour l'instant », « Messages indisponibles pour le moment » (première lecture) et « Nouveaux messages indisponibles » (relecture) avec Réessayer, message affiché à l'envoi |
| T13, ligne « Messages » avec pastille, en haut de la mission (sous l'étape) ; messagerie en plein écran ; mission terminée : ligne « Messages » sous l'en-tête, toujours ouverte (2026-12-10) | `/technicien/affectations/{id}#conversation` | oui, idem |

Composants communs `apps/web/components/messages/conversation.tsx` (conversation) et `conversation-sheet.tsx` (ligne, pastille et ouverture). **Plein écran** sur téléphone, grande fenêtre sur ordinateur (2026-12-10, demande du propriétaire : plus de messages visibles) ; la liste défile, la saisie reste en bas. À l'ouverture puis à chaque message reçu messagerie ouverte, la lecture est envoyée (`POST /bff/…/messages/read`) et la pastille revient à zéro ; fermée, la ligne reçoit le nombre du suivi de la demande (R03) ou d'une lecture dédiée, toutes les 15 à 30 secondes (T13). L'envoi se confirme en ligne (il prévient l'autre côté, ADR 0013) : le message apparaît aussitôt, « Envoi… », puis « Non envoyé » avec Réessayer (même clé `Idempotency-Key`) ou Supprimer. Hors ligne : « Envoyer » inactif. Photos : miniature ouverte dans un nouvel onglet, servie par `/bff/…/messages/{messageId}` (renvoi vers le lien temporaire).

**Envoi et brouillon hors de l'écran** (2026-12-28, demande du propriétaire ; `apps/web/lib/messages/outbox.ts`) : fermer la messagerie ou changer de page n'interrompt pas un envoi. Texte, photo ou vidéo en cours de saisie sont gardés sur l'appareil à chaque modification et reviennent, même après fermeture de l'onglet. La ligne « Messages » dit « Brouillon », « Envoi en cours… » ou « 1 message non envoyé » ; un échec sur une autre page s'annonce par une notification. Fermer l'onglet pendant un envoi l'arrête : le navigateur demande de confirmer, et le message revient « Non envoyé », avec « Réessayer » (même clé d'idempotence). Il n'est jamais renvoyé tout seul (ADR 0013). Tout est effacé à la déconnexion, au changement de personne et après 7 jours sans visite. Sur iPhone : fiche F30. Limite : deux onglets ouverts sur la même conversation ne partagent pas leur brouillon.

## Critères d'acceptation
- [x] Avant l'acceptation, la conversation est fermée et l'envoi refusé (`messages.e2e-spec.ts`).
- [x] Pendant l'affectation, les deux côtés écrivent (texte, photo, les deux) et lisent la même conversation, dans l'ordre ; photo d'un côté lisible par l'autre.
- [x] Message vide, fichier autre qu'une image ou texte trop long refusés.
- [x] Une notification pour l'autre côté, regroupée sur 10 minutes.
- [x] Une autre organisation (client ou technicien) ne lit ni n'écrit, ni par l'API ni en base ; personne n'écrit pour l'autre côté.
- [x] Aucun message modifiable ni supprimable en base.
- [x] Après la clôture : les deux côtés écrivent encore, le créateur de la demande est prévenu ; photos toujours lisibles (2026-12-10).
- [x] Coordonnées refusées (lien, e-mail, téléphone, application de messagerie) des deux côtés ; montants, heures et références acceptés.
- [x] Non lus : messages de l'autre côté seulement, remis à zéro par l'ouverture de la messagerie (pas par la lecture de la page), par personne ; lecture d'une autre organisation refusée, ni lue ni écrite en base pour un autre.
- [x] Vidéos des deux côtés (2026-12-21) : en préparation, puis lisibles par l'autre organisation, aperçu ; tiers refusé.
- [x] Brouillon retrouvé après rechargement, envoi terminé conversation quittée, message interrompu qui n'arrive qu'une fois (`apps/web/e2e/messages-arriere-plan.e2e.ts`).
- [x] Écrans vérifiés à 360 px et 1 440 px (envoi, réponse relue, photo, échec et nouvel essai, hors ligne, lecture seule, vide).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- **F24** : route d'administration `GET /v1/admin/service-requests/{id}/messages` (motif, audit), lecture dans un contexte système ou par une politique RLS dédiée aux administrateurs ; rien n'est à changer dans la table.
- **Non lus** : le compteur pourra s'afficher sur les listes (R01, T12) et l'accueil, à partir de `unread_count`.
- **Antivirus** (ADR 0008) : les photos sont partagées entre organisations, comme celles de F16 ; photos réécrites au dépôt (ADR 0028, lot 1, 2026-12-23) ; HEIC : analyse codée, à mettre en service (`apps/file-scanner/README.md`).
