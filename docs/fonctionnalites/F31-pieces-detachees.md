# F31 : Pièces détachées proposées par les CHR

- **Statut** : faite (2026-12-23, recherche, coordonnées et gestion des pièces ; place de marché à venir)
- **Issue(s)** : aucune (demande du propriétaire du 2026-12-23, sur la branche des équipes techniciennes)
- **Dépend de** : F04, F07, F08 (fichiers), F10 (structure `CHR`, dossier accepté), F11 (zone d'intervention, pour la distance)
- **Utilisée par / prévue pour** : une future place de marché des pièces (réservation, paiement, commission : F17 et un ADR de paiement avant tout code)

## Objectif
Un technicien trouve vite une pièce dont il a besoin : le service technique d'un CHR (hôtel, groupe de restaurants) propose les pièces de son stock, et tout utilisateur connecté les cherche par nom, marque ou référence, les plus proches de sa zone d'abord. « Voir les coordonnées » donne le contact à appeler ; ni réservation ni paiement sur la plateforme pour l'instant.

## Règles métier
Décisions du propriétaire du 2026-12-23 (R27) :
- **Qui propose** : le service technique d'un CHR, c'est-à-dire une organisation technicienne de structure `CHR`, par son propriétaire (permission `spare_part.manage`). Une société de réparation, un indépendant ou un restaurant client ne propose pas de pièces (409 `spare_parts_chr_only`).
- **Qui voit** : tout utilisateur connecté (techniciens et restaurateurs), jamais un visiteur anonyme (401). Les pièces d'un CHR ne sont visibles des autres qu'une fois son dossier technicien **accepté**, l'organisation active et non archivée ; une suspension les masque aussitôt (photo et coordonnées comprises). Le CHR peut les préparer avant (`visible: false`).
- **Ce qu'on obtient** : les coordonnées (personne à appeler, téléphone, lieu de retrait). La liste et le détail ne montrent que la ville, le département et le nom du CHR ; le téléphone et l'adresse ne sont lus qu'à la demande (`/contact`).
- **Pièce** : nom (obligatoire), marque, référence, type d'équipement du catalogue (facultatifs), état (`NEW` neuve, `USED` occasion), quantité (1 à 100 000), **prix indicatif facultatif** en centimes (rien n'est payé sur la plateforme), description (2 000 caractères), photo facultative (une image), lieu de retrait (adresse en France métropolitaine, géolocalisée si possible), personne et téléphone à appeler.
- **Recherche** : texte dans le nom, la marque, la description, ou la référence comparée sans espaces, tirets ni casse (« TH 55-20 » trouve « th5520 ») ; filtres par type d'équipement et par département. Ordre : distance depuis la zone d'intervention du technicien (point de départ), puis les plus récentes ; un restaurateur, ou une pièce dont l'adresse n'a pas été localisée, n'a pas de distance.
- **Photo** : visible de tous pour une pièce publiée ; le CHR voit aussi celle des pièces qu'il prépare avant l'acceptation de son dossier.
- **Retrait** : le CHR retire une pièce partie (vendue, utilisée) ; elle disparaît pour tous. Pas de suppression : la ligne reste (`WITHDRAWN`, `withdrawn_at`).
- **Hors ligne** (ADR 0013) : la recherche et les coordonnées demandent le réseau ; proposer, modifier ou retirer une pièce se confirme en ligne, rien ne part en file (la pièce est aussitôt visible des autres).

## Données concernées
`app.spare_parts` (migration `spare_parts`) : voir `../architecture/modele-donnees.md`. Fonctions `app.spare_part_sellers()` et `app.visible_spare_part_photo_file_ids()` (`SECURITY DEFINER`), politiques RLS `spare_parts_member`, `spare_parts_published`, `files_spare_part_photo`. Journal : `spare_part.created`, `spare_part.updated`, `spare_part.withdrawn`.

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

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Pièces détachées (technicien) : recherche, distance, « Voir les coordonnées », appel | `/technicien/pieces` (depuis Profil) | oui |
| Pièces détachées (restaurateur) | `/pieces` (lien depuis l'accueil) | oui |
| Mes pièces (propriétaire d'un service technique de CHR) : proposer, modifier, photo, retirer | `/technicien/pieces/gerer` (depuis Profil) | oui |
| Photo d'une pièce (BFF) | `/bff/pieces/{id}/photo` | sans objet |

Le type d'équipement (catalogue) est accepté par l'API, à la saisie comme en filtre de recherche, mais **pas encore proposé dans les écrans** (à ajouter avec un sélecteur du catalogue).

## Critères d'acceptation
- [x] Seul le propriétaire d'un service technique de CHR propose une pièce ; une société, un indépendant ou un restaurant reçoit 409 ou 403 (`test/spare-parts.e2e-spec.ts`).
- [x] Un autre technicien et un restaurateur la trouvent ; le technicien voit la distance ; ni téléphone ni adresse dans la liste et le détail ; les coordonnées à part ; 401 sans connexion.
- [x] Référence trouvée sans espaces ni tirets ; filtres par type et département ; la plus proche d'abord.
- [x] Pièces d'un CHR non accepté invisibles ; suspension : pièces, photo et coordonnées masquées, puis rétablies.
- [x] Photo : une image seulement ; une autre organisation ne modifie pas la pièce (404) ; pièce retirée : 404 partout.

## Ce qu'il faut prévoir pour les fonctionnalités liées
- **Place de marché** (plus tard) : réservation d'une quantité, paiement et commission demandent un ADR de paiement validé (ADR 0003 : prestataire non choisi) et les règles de F17 ; `price_cents` est aujourd'hui indicatif. Garder la ligne retirée (`WITHDRAWN`) plutôt que la supprimer servira l'historique des ventes.
- **Missions internes d'un CHR** (lot 2 de F10) : une pièce du stock pourra être rattachée à une intervention ; rien n'est prévu dans le schéma pour l'instant.
- Notifications (« une pièce que vous cherchez est disponible ») : non prévues ; elles passeraient par F12.
