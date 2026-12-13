# F12 : Notifications essentielles (centre interne + e-mail)

- **Statut** : faite (API ; centre de notifications fait côté restaurateur, à reprendre côté technicien). **Envoi réel des e-mails désactivé** en attendant le domaine : branche `claude/f12-sendgrid-domaine` (ADR 0010). `terraform apply` à faire avant le déploiement.
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-03)
- **Dépend de** : F02 (comptes), F10 (justificatifs des techniciens)
- **Utilisée par / prévue pour** : F13 à F17 (notifier demandes, devis, interventions, paiements), F04 (e-mail d'invitation), F24 (modèles administrables)

## Objectif
Chaque utilisateur dispose d'un centre de notifications dans l'application et reçoit les e-mails indispensables : lien de réinitialisation du mot de passe, lien de vérification de son adresse, et, pour les techniciens, les alertes d'expiration de leurs justificatifs.

## Décisions du propriétaire (2026-12-03)
- **E-mail** : SendGrid. **Asynchrone** : Redis + BullMQ dès F12. **Worker** : service Cloud Run séparé `my-api-worker` (ADR 0010).
- **Périmètre** : centre de notifications interne, e-mails de compte (F02), alertes des justificatifs (F10). Préférences par canal, SMS, push et invitations : plus tard.

## Règles métier
- **Centre de notifications** (`/v1/me/notifications`) : chacun ne voit que les siennes (RLS). Liste paginée (`limit`, `offset`), plus récentes d'abord, filtre `unread_only` ; `unread_count` dans la page et par `GET /v1/me/notifications/unread-count`. Marquer une notification comme lue (`notification_not_found`, 404, si elle n'existe pas ou appartient à un autre) ou tout marquer comme lu. **Suppression (2026-12-10)** : la personne supprime une notification, ses notifications lues ou toutes ; elle disparaît aussitôt pour elle (`deleted_at`), puis la base l'**efface définitivement 2 jours après** (tâche planifiée `notifications-purge`, chaque nuit à 3 h 20, fonction `app.purge_deleted_notifications()`), pour ne pas accumuler les notifications sur le long terme. `app_runtime` n'a toujours pas le droit `DELETE`.
- **Contenu** : `type` (`domaine.événement`, par exemple `technician_document.expiring_soon`), `title`, `body`, `link` (chemin du front où agir, commence par `/`), `data` (codes et dates utiles à l'affichage).
- **Une seule fois** : une notification porteuse d'une `dedupe_key` n'est créée (et son e-mail envoyé) qu'une fois par destinataire.
- **Vérification de l'adresse e-mail** : un lien est envoyé automatiquement à l'inscription (un échec d'envoi ne fait pas échouer l'inscription). `POST /v1/auth/email-verification/request` (connecté) renvoie un nouveau lien et rend caducs les précédents ; `email_already_verified` (409) si l'adresse est déjà vérifiée. Jeton aléatoire, **48 heures**, usage unique, stocké sous forme d'empreinte avec l'adresse visée. `POST /v1/auth/email-verification/confirm` (public) : `invalid_verification_token` (400) si le jeton est inconnu, utilisé, expiré, si le compte n'est pas actif ou si l'adresse du compte a changé. Page du front : `/verify-email?token=…`.
- **Réinitialisation du mot de passe** (F02b) : le lien `/reset-password?token=…` (30 minutes) est envoyé par e-mail ; rien n'est envoyé pour une adresse inconnue (réponse identique).
- **Alertes des justificatifs** (R20), tâche quotidienne à 7 h (heure de Paris), pour chaque justificatif exigé d'un technicien **accepté** et actif (échéance = expiration la plus lointaine des justificatifs non refusés et non archivés de ce type) :
  - `technician_document.expiring_soon` : dans les 21 jours avant l'expiration ;
  - `technician_document.expired` : pendant les 7 jours de grâce, avec la date de blocage ;
  - `technician_document.blocked` : au-delà, jusqu'au dépôt d'un justificatif valable.
  Une alerte par étape et par échéance (notification + e-mail, lien `/technicien/dossier`) ; un nouveau justificatif (nouvelle échéance) relance le cycle.
- **Envoi** : l'API dépose les e-mails dans la file `mail` ; le worker les envoie par SendGrid avec reprises (ADR 0010). En local, en test et en CI : envoi en mémoire, aucun e-mail réel. **Sur Cloud Run sans clé SendGrid (en attendant le domaine) : envoi désactivé**, e-mails abandonnés et journalisés ; les notifications internes sont créées normalement.

## Données concernées
Tables `notifications` et `email_verification_tokens`, fonction `app.technician_document_deadlines()` (migration `f12_notifications`). Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET | `/v1/me/notifications` | connecté | faite |
| GET | `/v1/me/notifications/unread-count` | connecté | faite |
| POST | `/v1/me/notifications/{id}/read` | connecté | faite |
| POST | `/v1/me/notifications/read-all` | connecté | faite |
| DELETE | `/v1/me/notifications/{id}` (204) | connecté | faite |
| DELETE | `/v1/me/notifications?read_only=true` (toutes, ou seulement les lues ; renvoie `unread_count`) | connecté | faite |
| POST | `/v1/auth/email-verification/request` | connecté | faite |
| POST | `/v1/auth/email-verification/confirm` | public | faite |
| GET / PUT | `/v1/me/notification-preferences` | connecté | prévue |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Centre de notifications (cloche + liste) | `/notifications` et cloche de l'en-tête (P13, `../web/pages-communes.md`) | faite (restaurateur et technicien : quatre états, lecture et suppression hors ligne en file ; bouton corbeille par notification, « Supprimer les lues » ou « Tout supprimer ») |
| Vérification de l'adresse | `/verify-email` (P06) et bandeau « Adresse e-mail non vérifiée » | faite (voir F02) |
| Nouveau mot de passe | `/reset-password` (P05) | à faire |

## Critères d'acceptation
- [x] Centre de notifications : liste, non lues, marquer comme lu, tout lire ; isolation vérifiée en base avec le rôle de l'API.
- [x] Suppression d'une notification, des lues, de toutes ; effacement définitif après 2 jours (`notifications.e2e-spec.ts`).
- [x] Lien de vérification envoyé à l'inscription et sur demande ; confirmation à usage unique.
- [x] Lien de réinitialisation envoyé par e-mail.
- [x] Alertes J-21, expiration et blocage, une seule fois par étape, avec e-mail.
- [x] File Redis + BullMQ, worker séparé sans route métier, tâche planifiée idempotente.
- [ ] `terraform apply` (Redis, worker) en dev et prod.
- [ ] Domaine, compte SendGrid, fusion de `claude/f12-sendgrid-domaine` (envoi réel des e-mails).
- [ ] Écrans.

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F13 à F17 : appeler `NotificationsService.notify(destinataire, { type, title, body, link, data, dedupeKey, email })` après la transaction métier (ou par une table `outbox_events` si l'envoi doit être garanti avec elle).
- Préférences par canal : table `notification_preferences` ; `notify` la consultera avant d'envoyer l'e-mail.
- F04 : e-mail d'invitation par le même module (`MailQueue`).
- F14 : temps réel (Socket.IO, adaptateur Redis) sur la même instance Memorystore.
