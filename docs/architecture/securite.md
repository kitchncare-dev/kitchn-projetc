# Sécurité applicative

Règles à appliquer dans tout le code de l'API et du front. Les sessions sont décrites dans `decisions/0004-authentification-sessions.md`.

## Autorisation : rôles, permissions, périmètre

Deux contrôles, **tous les deux obligatoires** sur chaque route métier :
1. **Permission** : l'utilisateur a-t-il, via un rôle, la permission demandée (`quote.approve`…) ?
2. **Périmètre** : la ressource appartient-elle à une organisation, un établissement ou une bibliothèque auxquels il a accès ?

Une ressource hors périmètre renvoie **404** (et non 403), pour ne pas révéler son existence.

### Rôles

| Rôle | Portée | Attribué via |
|---|---|---|
| `SUPER_ADMIN`, `ADMIN_TECHNICIANS`, `ADMIN_CUSTOMERS`, `ADMIN_OPERATIONS`, `ADMIN_FINANCE`, `SUPPORT`, `MODERATOR` | plateforme | `user_roles` |
| `CUSTOMER_OWNER`, `CUSTOMER_MANAGER`, `CUSTOMER_EMPLOYEE` | organisation cliente (restaurateur) | `organization_memberships.role` |
| `TECHNICIAN_OWNER`, `TECHNICIAN_MEMBER` | organisation technicienne | `organization_memberships.role` |

### Permissions
- Nommées `<ressource>.<action>` en anglais : `request.read`, `request.update_status`, `quote.approve`, `payment.refund`, `technician.verify`, `library.share`, `equipment.update`.
- Déclarées dans le code (une constante par permission) et en base (`permissions`, `role_permissions`) par migration de données.
- Chaque route déclare son accès par un décorateur, vérifié par la garde globale du module `auth` :
  - `@Public()` : sans authentification ;
  - `@AuthenticatedOnly()` : tout utilisateur connecté, sur ses propres données (« connecté » dans `routes.md`) ;
  - `@RequirePermission('admin:role.read')` : permission **plateforme** exigée ;
  - `@RequireOrganizationPermission('organization.read', 'organization' | 'establishment')` (module `organizations`) : membre actif de l'organisation de la route, dont le rôle a la permission ; pour un établissement, accès à cet établissement en plus. Non-membre : 404 ; permission manquante : 403.
  Une route sans aucun de ces décorateurs est **refusée** (403) et signalée dans les journaux.
- `SUPER_ADMIN` possède implicitement toutes les permissions plateforme ; son ensemble de permissions ne se modifie pas.
- **Premier super-administrateur** : aucun compte n'a de rôle au départ. L'humain l'attribue une fois par environnement, avec la même image que l'API, dans le Job de migration (seul à joindre la base) :
  `gcloud run jobs execute my-api-migrate --region europe-west9 --wait --args=scripts/grant-role.mjs,<email>,SUPER_ADMIN`.
  Les rôles suivants s'attribuent par `POST /v1/admin/users/{id}/roles`. Le dernier `SUPER_ADMIN` actif ne peut pas être retiré, et un administrateur ne retire pas ses propres rôles.
- Masquer un bouton côté front n'est **jamais** une protection.

### Isolation des organisations
- Toute table métier porte directement ou indirectement un `organization_id`.
- Les requêtes passent par les services du module, qui reçoivent le **contexte de l'utilisateur** et appliquent le filtre de périmètre ; jamais de `findMany` sur une table métier sans ce filtre.
- **Chaque module a un test de fuite** : un utilisateur de l'organisation A ne peut ni lire, ni modifier, ni lister une ressource de l'organisation B.
- En plus, PostgreSQL Row-Level Security (`decisions/0007-row-level-security.md`) : la base ne rend que les données des organisations de l'utilisateur de la requête ; un filtre oublié ne provoque pas de fuite.

Permission plateforme `admin:pricing.manage` (F13 B) : lire et modifier le barème des frais de déplacement (`SUPER_ADMIN` l'a implicitement).
Permission plateforme `admin:dispatch.manage` (F14) : lire et modifier les paramètres de diffusion (zones, durées des vagues, hausse de relance, règle d'arrivée sur place).
Permission plateforme `admin:appearance.manage` (F06, 2026-12-10) : changer la palette de couleurs de tout le site (accordée à aucun rôle ; `SUPER_ADMIN` l'a implicitement). La palette en vigueur est lisible sans connexion (`GET /v1/appearance`, aucune donnée personnelle).
Permission plateforme `admin:quote.manage` (F15) : lire et modifier les délais des devis (choix du restaurateur, planification).
Permission plateforme `admin:analytics.read` (F29, 2026-12-18) : indicateurs de toute la plateforme. Aucune politique de lecture n'est ouverte sur les tables : la fonction `app.platform_kpis` (`SECURITY DEFINER`, `search_path` fixé, exécutable par `app_runtime` seulement) vérifie elle-même la permission et ne renvoie que des agrégats (nombres, montants, médianes), jamais une ligne ni une donnée personnelle. Accordée à aucun rôle (`SUPER_ADMIN` l'a implicitement).

Permissions plateforme `admin:contact.read` et `admin:contact.manage` (2026-12-18) : lire les messages de la page publique « Nous contacter », les marquer traités ou à traiter ; accordées à aucun rôle (`SUPER_ADMIN` les a implicitement). Le dépôt d'un message est public, limité par adresse e-mail comme la connexion : un envoi massif avec des adresses différentes n'est pas bloqué (à revoir quand le BFF transmettra l'adresse IP du client).

Permission plateforme `admin:review.moderate` (F23, 2026-12-10) : lire les avis signalés par les techniciens et décider (conserver l'avis ou masquer son commentaire) ; accordée à aucun rôle (`SUPER_ADMIN` l'a implicitement). La RLS ne lui ouvre que les avis signalés et la seule colonne `comment_hidden_at`.

**Contexte système `dispatch`** (F14, `decisions/0011-contexte-systeme-diffusion.md`) : la diffusion lit et écrit entre l'organisation cliente et les organisations techniciennes sous un contexte posé par le code (`asDispatchSystem`, module `dispatch` seulement), transmis à PostgreSQL (`app.system`) et reconnu par des politiques RLS dédiées. L'organisation cliente ne voit jamais les propositions ; un technicien ne voit que les siennes ; adresse, contact et consignes d'accès ne lui sont montrés qu'après acceptation.

**Technicien affecté** (F14, migration `f14_arrival`) : tant que son affectation est active, son organisation **lit** la demande, son historique, ses pièces jointes et leurs fichiers par des politiques RLS dédiées (fonctions `app.assigned_service_request_ids()`, `app.assigned_service_request_file_ids()`), jamais en écriture. Ses positions (`assignment_positions`) ne sont lues et écrites que dans le contexte `dispatch` ; elles ne sont jamais montrées au restaurateur (seuls l'état et la distance de l'arrivée le sont).

**Devis** (F15) : rapport de diagnostic, devis, versions, lignes, créneaux et historique sont lisibles par l'organisation cliente et par celle du technicien ; l'API vérifie qui peut faire quoi (technicien affecté pour le rapport et le devis, `quote.approve` pour les décisions du client). Les délais sont appliqués par le worker dans le contexte système `quotes` (`decisions/0012-contexte-systeme-devis.md`), limité aux tables `quotes` et `quote_status_history`.

**Interventions** (F16) : interventions et photos lisibles par les deux organisations ; écrites par l'organisation du technicien (compte rendu figé après la fin) ; photos (fichiers du technicien) lisibles par l'organisation cliente (`app.customer_intervention_file_ids()`). Le code de démarrage (`assignment_start_codes`, migration `start_codes`, 2026-12-09) n'est lisible que par l'organisation cliente (politique `assignment_start_codes_customer` ; création à l'acceptation dans le contexte `dispatch`) ; le technicien le fait vérifier par `app.check_assignment_start_code` (`SECURITY DEFINER`, limitée à une affectation active de son organisation, 5 erreurs), qui ne renvoie jamais le code et le remplace dès qu'il a servi (usage unique). Le compteur d'erreurs est écrit hors de la transaction de la requête : un refus ne l'annule pas. L'ancienne fonction `app.check_quote_start_code` n'est plus appelée. La clôture écrit dans les tables du client dans le contexte système `interventions` (`decisions/0014-contexte-systeme-interventions.md`). Photos réécrites au dépôt, HEIC analysés par l'antivirus une fois le service déployé (ADR 0028).

**Messagerie** (F22) : messages lisibles par l'organisation cliente (tous ceux de la demande) et par celle du technicien (ceux de ses affectations, même terminées) ; écrits par l'utilisateur connecté, pour son côté, tant que l'affectation est active (politique RLS), jamais modifiés ni supprimés (droits `SELECT, INSERT`). Photos (fichiers de l'organisation de l'auteur) lisibles par l'autre organisation (`app.message_file_ids()`). Lecture par l'administration pour les litiges : à faire avec F24. Photos réécrites au dépôt, HEIC analysés par l'antivirus une fois le service déployé (ADR 0028). Un message retenu (`message_holds`) n'est lisible que de son auteur ; le contexte système « messages » ne sert qu'au worker.

### Permissions des rôles d'organisation (catalogue provisoire, R18)
| Permission | `CUSTOMER_OWNER` | `CUSTOMER_MANAGER` | `CUSTOMER_EMPLOYEE` | `TECHNICIAN_OWNER` | `TECHNICIAN_MEMBER` |
|---|:-:|:-:|:-:|:-:|:-:|
| `organization.read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `organization.update` | ✓ | | | ✓ | |
| `organization.manage_members` | ✓ | | | ✓ | |
| `establishment.read` | ✓ | ✓ | ✓ | | |
| `establishment.create` | ✓ | | | | |
| `establishment.update` | ✓ | ✓ | | | |
| `establishment.access_all` | ✓ | | | | |
| `equipment.read` | ✓ | ✓ | ✓ | | |
| `equipment.manage` | ✓ (délégable) | | | | |
| `library.manage` | ✓ | | | | |
| `request.create` | ✓ | ✓ | ✓ | | |
| `request.read` | ✓ | ✓ | ✓ | | |
| `request.cancel` | ✓ | ✓ | ✓ | | |
| `offer.read` | | | | ✓ | ✓ |
| `offer.respond` | | | | ✓ | ✓ |
| `assignment.read` | | | | ✓ | ✓ |
| `assignment.update` | | | | ✓ | ✓ |
| `quote.write` | | | | ✓ | ✓ |
| `quote.approve` | ✓ | ✓ | ✓ | | |
| `intervention.read` | ✓ | ✓ | ✓ | | |
| `intervention.update` | | | | ✓ | ✓ |
| `message.send` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `request.review` | ✓ | ✓ | ✓ | | |
| `technician.favorite` | ✓ | ✓ | ✓ | | |
| `technician.manage` | | | | ✓ | |
| `spare_part.manage` | | | | ✓ | |

Sans `establishment.access_all`, un membre ne voit que les établissements qui lui sont attribués (et leurs bibliothèques, équipements, documents et demandes d'intervention). Les permissions `request.*` (F13, décision du 2026-12-04) sont données aux trois rôles clients ; `offer.*` (F14 : consulter, accepter ou décliner une proposition) et `assignment.*` (F14 : consulter son affectation, signaler son départ, envoyer sa position) aux deux rôles techniciens ; `quote.write` (F15 : rapport et devis) aux deux rôles techniciens, `quote.approve` (F15 : accepter, planifier, refuser, choisir un créneau, rouvrir) aux trois rôles clients (proposition à valider). `intervention.read` (F16 : compte rendu et photos) aux trois rôles clients, `intervention.update` (F16 : démarrer, compte rendu, photos, fin, clôture) aux deux rôles techniciens. `message.send` (F22 : écrire dans la conversation d'une demande affectée) aux cinq rôles ; la lecture suit `request.read` et `assignment.read`. `request.review` (F23 : noter l'intervention clôturée) aux trois rôles clients ; seul le créateur de la demande note effectivement (RLS et service), dans la semaine qui suit la clôture. `technician.favorite` (2026-12-18 : ajouter ou retirer un technicien favori, prévenu en premier) aux trois rôles clients, comme la création des demandes (à valider). `technician.manage` (2026-12-23, R14 : gérer l'équipe d'une société de réparation ou d'un CHR, voir ses demandes et missions, accepter une proposition pour un de ses techniciens, réaffecter une mission avant le départ) au seul propriétaire technicien. **Cloisonnement dans une équipe** : les propositions et affectations sont lisibles par toute l'organisation technicienne (RLS) ; la garde d'organisation refuse donc, pour une proposition ou une affectation, tout membre qui n'en est pas le technicien, sauf s'il a `technician.manage` (404, comme hors périmètre), et chaque geste du technicien (départ, arrivée, devis…) vérifie en plus qu'il est le technicien affecté. **Compte provisoire** (créé par une équipe) : tant que le mot de passe n'est pas changé, la garde d'authentification refuse toute route non marquée `@AllowedWithTemporaryPassword()` (`password_change_required`, 403) ; le mot de passe provisoire n'est ni stocké en clair, ni journalisé, ni rejoué par l'idempotence. `spare_part.manage` (2026-12-23, F31, R27 : proposer, modifier et retirer les pièces du stock) au seul propriétaire technicien, et le service n'accepte qu'une organisation de structure `CHR` (409 `spare_parts_chr_only`) ; elle couvre aussi l'import, les réglages et le jeton de synchronisation (R28). **Pièces publiées** : la politique `spare_parts_published` laisse tout utilisateur connecté lire les pièces `AVAILABLE` en stock (quantité non nulle) des CHR que renvoie `app.spare_part_sellers()` (`SECURITY DEFINER` : organisation technicienne `CHR` active, non archivée, dossier du propriétaire accepté) ; leurs photos par `files_spare_part_photo`. Le téléphone et l'adresse ne sortent que par `/contact`, jamais dans la liste ni le détail. Fiche d'un technicien vue par un restaurateur : seulement un technicien qui a servi une de ses organisations, par des fonctions de la base qui ne rendent que ce qui s'affiche (ville de départ, jamais l'adresse ni la position ; avis sans auteur). Ce tableau est créé par les migrations F04, F08, F13, F14, F15, F16, F22, F23 et `technician_photo_favorites` et modifiable par migration ; il reste à valider par le propriétaire (`../fonctionnalites/regles-a-valider.md`, R18).

**Permissions déléguées** (F08, R11) : un propriétaire peut accorder à un membre une permission délégable (aujourd'hui `equipment.manage`) en plus de son rôle (`organization_member_permissions`). Les permissions effectives d'un membre sont celles de son rôle et celles qui lui sont déléguées. On ne délègue que ce que son propre rôle donne (pas de cascade) ; les délégations tombent avec l'appartenance ; chaque changement est audité.

## Mesures obligatoires
| Sujet | Règle |
|---|---|
| Transport | HTTPS partout (Cloud Run) ; HSTS en production |
| Mots de passe | Argon2id ; 8 caractères au moins, dont un chiffre, une majuscule et un caractère spécial (2026-12-10) ; jamais dans un log |
| Validation | Un DTO d'entrée par opération, `ValidationPipe` global avec `whitelist` et `forbidNonWhitelisted` ; longueurs maximales sur tous les textes |
| SQL | Client Prisma ou `$queryRaw` en gabarit ; `$queryRawUnsafe` / `$executeRawUnsafe` interdits ; aucune concaténation de SQL |
| Base | L'API se connecte avec un utilisateur IAM sans droit de structure (`decisions/0006-acces-base-moindre-privilege.md`), sur réseau privé (`decisions/0005-reseau-prive-cloud-sql.md`) |
| Abus | Limitation de débit sur les routes d'authentification et de récupération ; second facteur : 10 essais par quart d'heure et par compte (par instance) |
| Navigateur (front) | En-têtes sur toutes les réponses (`apps/web/next.config.ts`) : politique de contenu (`Content-Security-Policy` : scripts du site seulement, stockage et carte autorisés, aucun affichage dans un cadre), HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`. Le lecteur de codes des plaques (`/vendor/zxing/worker.js`, ADR 0030) a sa propre politique : lui seul peut exécuter du WebAssembly. **Un nouveau domaine appelé par le navigateur s'ajoute à cette liste**, sinon il est bloqué |
| Réponses de l'API | `Cache-Control: no-store`, `nosniff`, HSTS, pas de `X-Powered-By` (`apps/api/src/app.setup.ts`) |
| Adresse de retour (`?suite=`) | Toujours par `safeNextPath` (`apps/web/lib/safe-redirect.ts`) : un chemin du site, jamais une autre origine |
| Invitations | Répondre exige une adresse e-mail **vérifiée** (`403 email_not_verified`) : l'inscription ouvre une session avant la vérification |
| Exports CSV | Un texte saisi qui commence par `=`, `+`, `-` ou `@` est précédé d'une apostrophe (pas de formule dans le tableur) |
| Fichiers | Type réel vérifié, taille maximale, nom aléatoire, stockage privé, URL signée courte |
| Secrets | Secret Manager → variables d'environnement ; jamais dans Git, le front ou un log |
| Paiement | Aucun numéro de carte stocké ; webhooks à signature vérifiée et traitement idempotent |
| Concurrence | Affectations et acceptations dans une transaction avec verrou (`SELECT … FOR UPDATE`) ou contrainte d'unicité ; test de double acceptation |
| Idempotence | En-tête `Idempotency-Key` sur les créations et décisions sensibles (`api.md`) ; clés propres à chaque utilisateur (RLS), conservées 8 jours |
| CORS | Aucune origine navigateur autorisée tant que seul le BFF appelle l'API |
| Jeton de synchronisation des pièces (F31, R28) | Seul accès sans session : `POST /v1/spare-parts/sync`, appelé par le logiciel de stock d'un CHR via le relais public du front (`/api/pieces/synchronisation`). Jeton aléatoire de 256 bits préfixé `kitchn_sp_`, montré une seule fois ; en base, seulement son empreinte SHA-256 et ses 4 derniers caractères ; jamais journalisé ni audité. Retrouvé par `app.spare_part_integration_by_token()` (`SECURITY DEFINER`, compte du créateur actif seulement), il vaut son créateur, dont l'appartenance, la permission `spare_part.manage` et l'organisation sont revérifiées à chaque appel ; l'organisation vient du jeton, jamais du corps. Garde propre à cette seule route (décorateur `@SparePartSyncTokenAuth()`) : le jeton n'ouvre aucune autre route et une session n'ouvre pas celle-ci. Limite de 30 appels par minute par jeton, 200 pièces et 100 Ko par appel. Remplacer ou révoquer le jeton l'invalide aussitôt |
| E-mails | Liens à jeton aléatoire, à usage unique et à durée courte (empreinte seule en base) ; suivi des clics désactivé chez SendGrid ; ni adresse, ni contenu, ni jeton dans les journaux (`decisions/0010-notifications-sendgrid-redis.md`) |
| Worker | `my-api-worker` n'expose aucune route métier (seulement `/health`) et n'accepte que le trafic interne ; Redis sur réseau privé, avec mot de passe et TLS |

## Journal d'audit
Table `audit_logs` (F05). Sont **obligatoirement** audités :
- connexions administrateur, échecs répétés de connexion ;
- changements de rôles et de permissions, partages de bibliothèque ;
- suspension / réactivation de compte, validation / refus de technicien ;
- toute modification administrative de statut (motif obligatoire) ;
- acceptation de devis, affectation, remboursement, décision de litige.

Le journal d'audit n'est pas l'historique métier visible par le client (ex. `equipment_events`). Aucun secret, mot de passe ni jeton n'y est écrit (masquage par `redact()` dans le module `audit`).

Mise en œuvre (`../fonctionnalites/F05-journal-audit.md`) : écriture par `AuditService.record()` dans la transaction de l'opération ; table en ajout seul (`INSERT, SELECT`) ; lecture réservée à `admin:audit.read`, par l'API et par la RLS ; chaque requête porte un identifiant de corrélation `X-Request-Id`, enregistré avec la trace. Déjà audités : connexions administrateur, échecs de connexion, suspensions et réactivations de compte et d'organisation, activation et échecs du second facteur, usage de la phrase de secours, permissions déléguées, déplacements et archivages d'équipements, décisions sur les dossiers techniciens et leurs justificatifs, rôles plateforme et permissions des rôles, membres et invitations d'organisation, accès aux établissements, modifications du barème des frais de déplacement (`travel_fee_settings.updated`, F13 B) et des paramètres de diffusion (`dispatch_settings.updated`, F14), affectations et arrivées sur place (`assignment.created`, `assignment.arrived`, F14), décisions sur les devis (`quote.accepted`, `quote.slot_chosen`, `quote.refused`, F15) et délais des devis (`quote_settings.updated`, F15), apparence du site (`appearance_settings.updated`, F06), décisions sur les avis signalés (`review_report.resolved`, F23).

## Données personnelles (RGPD)
- Collecter le minimum ; durée de conservation définie pour chaque donnée personnelle (sessions, IP, messages).
- Les conditions d'utilisation et politiques de confidentialité acceptées sont versionnées et leur acceptation conservée (F02).
- Sous-traitants recevant des données personnelles : API Adresse de l'État, IGN (adresses saisies et texte tapé dans le champ d'adresse, ADR 0017), SendGrid (adresse e-mail, prénom et contenu des e-mails, ADR 0010), OpenFreeMap (adresse IP du technicien et zones de carte affichées, ADR 0015) : à mentionner dans la politique de confidentialité.
