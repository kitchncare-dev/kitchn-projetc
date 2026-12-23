# F31 : Pièces détachées proposées par les CHR

- **Statut** : faite (2026-12-23, recherche, coordonnées, gestion, import CSV et route de synchronisation ; synchronisation automatique et place de marché à venir)
- **Issue(s)** : aucune (demande du propriétaire du 2026-12-23, sur la branche des équipes techniciennes)
- **Dépend de** : F04, F07, F08 (fichiers), F10 (structure `CHR`, dossier accepté), F11 (zone d'intervention, pour la distance)
- **Utilisée par / prévue pour** : une future place de marché des pièces (réservation, paiement, commission : F17 et un ADR de paiement avant tout code)

## Objectif
Un technicien trouve vite une pièce dont il a besoin : le service technique d'un CHR (hôtel, groupe de restaurants) propose les pièces de son stock, et tout utilisateur connecté les cherche par nom, marque ou référence, avec un filtre « Les plus proches de moi ». « Voir les coordonnées » donne le contact à appeler ; ni réservation ni paiement sur la plateforme pour l'instant.

## Règles métier
Décisions du propriétaire du 2026-12-23 (R27) :
- **Qui propose** : le service technique d'un CHR, c'est-à-dire une organisation technicienne de structure `CHR`, par son propriétaire (permission `spare_part.manage`). Une société de réparation, un indépendant ou un restaurant client ne propose pas de pièces (409 `spare_parts_chr_only`).
- **Qui voit** : tout utilisateur connecté (techniciens et restaurateurs), jamais un visiteur anonyme (401). Les pièces d'un CHR ne sont visibles des autres qu'une fois son dossier technicien **accepté**, l'organisation active et non archivée ; une suspension les masque aussitôt (photo et coordonnées comprises). Le CHR peut les préparer avant (`visible: false`).
- **Ce qu'on obtient** : les coordonnées (personne à appeler, téléphone, lieu de retrait). La liste et le détail ne montrent que la ville, le département et le nom du CHR ; le téléphone et l'adresse ne sont lus qu'à la demande (`/contact`).
- **Pièce** : nom (obligatoire), marque, référence, type d'équipement du catalogue (facultatifs), état (`NEW` neuve, `USED` occasion), quantité (1 à 100 000 à la saisie, 0 possible ensuite : épuisée), **prix indicatif facultatif** en centimes (rien n'est payé sur la plateforme), description (2 000 caractères), photo facultative (une image), lieu de retrait (adresse en France métropolitaine, géolocalisée si possible), personne et téléphone à appeler.
- **Recherche** : texte dans le nom, la marque, la description, ou la référence comparée sans espaces, tirets ni casse (« TH 55-20 » trouve « th5520 ») ; filtres par type d'équipement et par département. Tri `sort` : `NEAREST` (défaut de l'API) ou `RECENT`. À l'écran, les plus récentes d'abord et le filtre « Les plus proches de moi » (demande du propriétaire, 2026-12-23).
- **Distance** : jusqu'au lieu de retrait de la pièce, depuis, dans l'ordre : l'établissement demandé (`from_establishment_id`, l'établissement courant du restaurateur), le point de départ de la zone d'intervention du technicien, le dépôt du CHR (lieu de retrait de sa dernière pièce localisée). `distance_from` dit lequel ; `null` si aucun n'est connu : ni distance, ni filtre à l'écran. Une pièce dont l'adresse n'a pas été localisée n'a pas de distance et passe en dernier.
- **Photo** : visible de tous pour une pièce publiée ; le CHR voit aussi celle des pièces qu'il prépare avant l'acceptation de son dossier.
- **Retrait** : le CHR retire une pièce partie (vendue, utilisée) ; elle disparaît pour tous. Pas de suppression : la ligne reste (`WITHDRAWN`, `withdrawn_at`).
- **Quantité 0** : une pièce épuisée reste dans « Mes pièces » mais n'est plus visible des autres (recherche, détail, coordonnées, photo) jusqu'à son retour en stock. Une nouvelle pièce saisie à la main en compte une au moins ; la modification accepte 0.
- **Import et synchronisation** (R28, décisions du propriétaire du 2026-12-23) : le CHR envoie ses pièces, on ne va jamais les lire chez lui.
  - Deux entrées pour la même règle : un **fichier CSV** déposé dans « Mes pièces » (2 Mo, 2 000 lignes), ou la **route de synchronisation** appelée par son logiciel de stock ou un outil d'automatisation (Zapier, Make…) avec un **jeton** (200 pièces et 100 Ko par appel, 30 appels par minute et par jeton : envoyer un gros stock par lots).
  - Chaque pièce porte une **référence interne** (`external_ref`, unique par CHR) qui la relie au logiciel.
  - **Aucune pièce n'est retirée par un import** : une pièce absente du fichier reste telle quelle ; une quantité de 0 la rend seulement invisible.
  - Une pièce **déjà présente ne reçoit que sa quantité et son prix** (le prix seulement si la colonne existe ; une case vide l'efface). Nom, description, état, photo, lieu et contact ne sont jamais écrasés.
  - Une **nouvelle** pièce prend le nom, la référence, la marque, l'état et la description du fichier ; le **lieu de retrait, le contact et l'état par défaut** viennent des réglages de l'import (à enregistrer d'abord : 409 `import_settings_required`).
  - Les pièces **saisies à la main** (sans référence interne) ne sont jamais touchées ; une pièce **retirée à la main** n'est pas remise en ligne (comptée « ignorée »).
  - Erreurs **ligne par ligne**, les autres lignes passent ; une référence en double est refusée sur toutes ses lignes ; une nouvelle pièce sans nom est refusée. **Aperçu** (`dry_run`) avant l'import dans l'écran. Une ligne inchangée n'est pas réécrite (l'ordre « récentes d'abord » ne bouge pas).
  - Fichier : séparateur `;`, `,` ou tabulation, UTF-8 ou Windows-1252 (export d'Excel en français), virgule décimale, en-têtes reconnus en français ou en anglais (modèle téléchargeable). Un classeur `.xlsx` est refusé (422 `unsupported_file_type`) : l'enregistrer en CSV.
  - **Jeton** : un seul par CHR, créé par le propriétaire, **montré une seule fois** (seule son empreinte SHA-256 est gardée, avec ses 4 derniers caractères) ; le remplacer invalide l'ancien ; révocable. Il vaut son créateur, dont les droits sont revérifiés à chaque appel (compte actif, membre avec `spare_part.manage`, organisation non suspendue : 403 `organization_suspended`) ; l'organisation vient du jeton, jamais du corps. Il n'ouvre aucune autre route, et la session d'un utilisateur n'ouvre pas la synchronisation (401 `invalid_sync_token`).
  - **Plus tard** : aller lire nous-mêmes le stock dans le logiciel du CHR (MaintainX, DIMO Maint…) demande de conserver ses clés d'accès chiffrées : ADR et stockage de secrets (KMS) à valider par le propriétaire avant tout code.
- **Lieu de retrait et contact préremplis** (demande du propriétaire, 2026-12-23) : rien à ressaisir d'une pièce à l'autre. Lieux proposés, sans doublon d'adresse : l'adresse du service technique, les établissements des organisations clientes de la même personne, le lieu des imports, celui de la dernière pièce. Par défaut : celui de la dernière pièce, sinon des imports, sinon le premier lieu. Une seule adresse : elle est affichée avec « Modifier » ; plusieurs : un choix. Téléphone : celui de la dernière pièce, des imports, de l'établissement, sinon du compte.
- **Hors ligne** (ADR 0013) : la recherche et les coordonnées demandent le réseau ; proposer, modifier ou retirer une pièce se confirme en ligne, rien ne part en file (la pièce est aussitôt visible des autres).

## Données concernées
`app.spare_parts` (migration `spare_parts`) : voir `../architecture/modele-donnees.md`. Fonctions `app.spare_part_sellers()` et `app.visible_spare_part_photo_file_ids()` (`SECURITY DEFINER`), politiques RLS `spare_parts_member`, `spare_parts_published`, `files_spare_part_photo`. Journal : `spare_part.created`, `spare_part.updated`, `spare_part.withdrawn`.
Import et synchronisation (migration `spare_part_sync`) : colonne `spare_parts.external_ref`, table `app.spare_part_integrations` (réglages et empreinte du jeton), fonction `app.spare_part_integration_by_token()` (`SECURITY DEFINER`), politique `spare_part_integrations_member`. Journal : `spare_part.imported` (un par import, avec les comptes), `spare_part_integration.updated`, `spare_part_integration.token_created`, `spare_part_integration.token_revoked` (jamais la valeur du jeton).

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| GET | `/v1/spare-parts` | connecté | faite |
| GET | `/v1/spare-parts/{id}` | connecté | faite |
| GET | `/v1/spare-parts/{id}/contact` | connecté | faite |
| GET | `/v1/spare-parts/{id}/photo` | connecté | faite |
| GET | `/v1/organizations/{id}/spare-parts` | spare_part.manage | faite |
| POST | `/v1/organizations/{id}/spare-parts` | spare_part.manage | faite |
| PATCH | `/v1/organizations/{id}/spare-parts/{partId}` | spare_part.manage | faite |
| POST | `/v1/organizations/{id}/spare-parts/{partId}/withdraw` | spare_part.manage | faite |
| PUT, DELETE | `/v1/organizations/{id}/spare-parts/{partId}/photo` | spare_part.manage | faite |
| GET, PUT | `/v1/organizations/{id}/spare-parts/integration` | spare_part.manage | faite |
| POST, DELETE | `/v1/organizations/{id}/spare-parts/integration/token` | spare_part.manage | faite |
| POST | `/v1/organizations/{id}/spare-parts/import` | spare_part.manage | faite |
| POST | `/v1/spare-parts/sync` | jeton de synchronisation | faite |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Pièces détachées (technicien) : recherche au fil de la frappe (300 ms, ou tout de suite avec la touche Rechercher du clavier ; ni bouton ni département), vignettes avec photo (prix, nom, état, stock, ville, distance), filtre « Les plus proches de moi » (`?tri=proche`) ; pour un CHR, deux onglets « Trouver une pièce » et « Gérer mes pièces » | `/technicien/pieces` (onglet « Pièces » de la navigation) | oui |
| Fiche d'une pièce (technicien) : photo, caractéristiques, description ; « Voir le lieu et le contact » puis adresse, carte du lieu (OpenFreeMap, ADR 0015), « Y aller » (application de navigation de l'appareil) et « Appeler » ; le retour garde la recherche | `/technicien/pieces/{id}` | oui |
| Pièces détachées (restaurateur) : même recherche, distances depuis l'établissement courant, en lignes, « Voir les coordonnées » | `/pieces` (lien depuis l'accueil) | oui |
| Mes pièces (propriétaire d'un service technique de CHR) : proposer (« Ajouter une pièce », lieu et contact préremplis), modifier, photo, retirer ; 20 par page, recherche dans son stock au-delà de 20 pièces ; « Épuisée, non visible » à quantité 0 ; retirer une pièce importée prévient qu'aucun import ne la remettra en ligne | `/technicien/pieces/gerer` (onglet « Gérer mes pièces », ou depuis Profil) | oui |
| Photo d'une pièce (BFF) | `/bff/pieces/{id}/photo` | sans objet |
| Importer mes pièces : lieu et contact par défaut, fichier CSV (modèle, aperçu, import), jeton de synchronisation (créer, copier une fois, remplacer ou révoquer après confirmation) | `/technicien/pieces/import` (depuis Mes pièces) | oui |
| Point de synchronisation public (relais du BFF vers l'API, qui reste cachée) | `POST /api/pieces/synchronisation` | sans objet |

Le type d'équipement (catalogue) est accepté par l'API, à la saisie comme en filtre de recherche, mais **pas encore proposé dans les écrans** (à ajouter avec un sélecteur du catalogue).

## Critères d'acceptation
- [x] Seul le propriétaire d'un service technique de CHR propose une pièce ; une société, un indépendant ou un restaurant reçoit 409 ou 403 (`test/spare-parts.e2e-spec.ts`).
- [x] Un autre technicien et un restaurateur la trouvent ; le technicien voit la distance ; ni téléphone ni adresse dans la liste et le détail ; les coordonnées à part ; 401 sans connexion.
- [x] Référence trouvée sans espaces ni tirets ; filtres par type et département ; la plus proche d'abord, ou la plus récente (`sort=RECENT`) ; distance depuis la zone, le dépôt ou un établissement accessible (404 sinon).
- [x] Les coordonnées donnent la position du lieu de retrait (carte et « Y aller » de la fiche technicien).
- [x] Pièces d'un CHR non accepté invisibles ; suspension : pièces, photo et coordonnées masquées, puis rétablies.
- [x] Photo : une image seulement ; une autre organisation ne modifie pas la pièce (404) ; pièce retirée : 404 partout.
- [x] Import de 2 000 lignes puis de leurs 2 000 nouvelles quantités en moins d'une seconde chacun (local) ; « Mes pièces » paginées et cherchables.
- [x] Import CSV : réglages exigés, aperçu sans effet, création, réimport sans écriture, quantité et prix seuls mis à jour, quantité 0 invisible, pièce retirée ignorée, erreurs ligne par ligne, `.xlsx` refusé (`test/spare-parts-sync.e2e-spec.ts`, `csv-import.spec.ts`).
- [x] Jeton : montré une fois, refusé sur les autres routes, session refusée sur la synchronisation, remplacé ou révoqué : invalide ; créateur suspendu : 401 ; organisation suspendue : 403 ; un autre CHR n'atteint pas les pièces du premier ; corps de plus de 100 Ko : 413.

## Ce qu'il faut prévoir pour les fonctionnalités liées
- **Place de marché** (plus tard) : réservation d'une quantité, paiement et commission demandent un ADR de paiement validé (ADR 0003 : prestataire non choisi) et les règles de F17 ; `price_cents` est aujourd'hui indicatif. Garder la ligne retirée (`WITHDRAWN`) plutôt que la supprimer servira l'historique des ventes.
- **Missions internes d'un CHR** (lot 2 de F10) : une pièce du stock pourra être rattachée à une intervention ; rien n'est prévu dans le schéma pour l'instant.
- Notifications (« une pièce que vous cherchez est disponible ») : non prévues ; elles passeraient par F12.
