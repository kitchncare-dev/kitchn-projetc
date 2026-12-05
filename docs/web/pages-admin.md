# Espace administration

Utilisateurs ayant au moins une permission **plateforme** (`GET /v1/me/permissions` → `platform`), second facteur vérifié pour la session (`espaces.md`). Adresses sous `/admin`. `SUPER_ADMIN` a toutes les permissions.
Chaque rubrique n'apparaît dans le menu que si l'utilisateur a sa permission de lecture ; chaque bouton, que s'il a la permission d'action indiquée.
Toutes les pages sont **à faire** ; l'API de chaque page est **faite** sauf mention contraire.

## Accès

### A01 `/admin/securite` : activer le second facteur (F06)
- **Données** : `GET /v1/auth/mfa` (activé ou non, vérifié pour la session).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Activer | non activé | `POST /v1/auth/mfa/setup` : QR code et phrase de secours (affichée **une seule fois**) | saisie du premier code |
| Valider le code | activation en cours | `POST /v1/auth/mfa/verify` | `/admin` |

### A02 `/admin/verification` : code du second facteur (F06)
| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Valider | toujours | code à 6 chiffres ; `POST /v1/auth/mfa/verify` | adresse demandée, ou `/admin` |
| Utiliser la phrase de secours | toujours | `POST /v1/auth/mfa/recover` | nouvelle activation du second facteur |

### A03 `/admin` : accueil
Liens vers les rubriques permises, et compteurs utiles (dossiers techniciens à instruire). Pas d'indicateurs d'activité avant F29.

## Comptes et organisations

| Page | Permission de lecture | Données | Boutons (permission) → action |
|---|---|---|---|
| A10 `/admin/utilisateurs` (F06) | `admin:user.read` | `GET /v1/admin/users` (recherche) | ligne → `/admin/utilisateurs/{id}` |
| A11 `/admin/utilisateurs/{id}` (F03, F06) | `admin:user.read` | `GET /v1/admin/users/{id}`, `GET /v1/admin/roles` | Suspendre (`admin:user.suspend`) → `POST /v1/admin/users/{id}/suspend` ; Réactiver (idem) → `/reactivate` ; Attribuer un rôle (`admin:role.assign`) → `POST /v1/admin/users/{id}/roles` ; Retirer un rôle (idem) → `DELETE /v1/admin/users/{id}/roles/{roleId}` |
| A12 `/admin/organisations` (F06) | `admin:organization.read` | `GET /v1/admin/organizations` (recherche, type, statut) | ligne → `/admin/organisations/{id}` |
| A13 `/admin/organisations/{id}` (F06) | `admin:organization.read` | `GET /v1/admin/organizations/{id}` | Suspendre (`admin:organization.suspend`) → `POST /v1/admin/organizations/{id}/suspend` ; Réactiver (idem) → `/reactivate` |
| A14 `/admin/roles` (F03) | `admin:role.read` | `GET /v1/admin/roles`, `GET /v1/admin/permissions` | Enregistrer les permissions d'un rôle (`admin:role.update`) → `PUT /v1/admin/roles/{id}/permissions` |
| A15 `/admin/journal` (F05) | `admin:audit.read` | `GET /v1/admin/audit-logs` (filtres : action, ressource, organisation, auteur, période) | aucun (lecture seule) |

Suspendre demande une confirmation avec motif ; le dernier `SUPER_ADMIN` ne peut pas être retiré, et un administrateur ne retire pas ses propres rôles (l'API le refuse).

## Techniciens

| Page | Permission de lecture | Données | Boutons (permission) → action |
|---|---|---|---|
| A20 `/admin/techniciens` (F10) | `admin:technician.read` | `GET /v1/admin/technician-profiles` (filtre par statut ; « à instruire » par défaut) | ligne → `/admin/techniciens/{id}` |
| A21 `/admin/techniciens/{id}` (F10, F11) | `admin:technician.read` | `GET /v1/admin/technician-profiles/{id}` (avec `allowed_actions`), `GET /v1/admin/technician-profiles/{id}/coverage` | avec `admin:technician.verify`, selon `allowed_actions` : Commencer l'instruction → `/start-review` ; Demander un complément (motif) → `/request-changes` ; Accepter → `/accept` ; Refuser (motif) → `/refuse` ; Suspendre (motif) → `/suspend` ; Réintégrer → `/reinstate` (toutes sous `POST /v1/admin/technician-profiles/{id}`). Par justificatif : Télécharger → `GET /v1/admin/technician-documents/{id}/download` ; Accepter → `POST …/{id}/accept` ; Refuser (motif) → `POST …/{id}/reject` |
| A22 `/admin/justificatifs` (F10) | `admin:technician.read` | `GET /v1/admin/technician-document-types` | Ajouter un type (`admin:technician.verify`) → `POST /v1/admin/technician-document-types` ; Modifier (exigé, expiration, actif) → `PATCH …/{id}` |

## Catalogue

| Page | Permission | Données | Boutons → action |
|---|---|---|---|
| A30 `/admin/catalogue` (F07) | `admin:catalog.manage` | `GET /v1/admin/catalog/categories`, `GET /v1/admin/catalog/equipment-types` | Ajouter une catégorie → `POST /v1/admin/catalog/categories` ; Modifier → `PATCH …/categories/{id}` ; Ajouter un type → `POST /v1/admin/catalog/equipment-types` ; Modifier → `PATCH …/equipment-types/{id}` |
| A31 `/admin/catalogue/types/{id}` (F07) | `admin:catalog.manage` | `GET /v1/catalog/equipment-types/{id}`, `GET /v1/admin/catalog/attribute-definitions` | Enregistrer les caractéristiques du type → `PUT /v1/admin/catalog/equipment-types/{id}/attributes` ; Ajouter une caractéristique → `POST /v1/admin/catalog/attribute-definitions` ; Modifier → `PATCH …/{id}` |
| A32 `/admin/catalogue/marques` (F08) | `admin:catalog.manage` | `GET /v1/admin/catalog/brands` | Ajouter → `POST /v1/admin/catalog/brands` ; Modifier → `PATCH …/{id}` ; Types associés → `PUT /v1/admin/catalog/brands/{id}/equipment-types` |

## Paramètres de la plateforme

| Page | Permission | Données | Boutons → action |
|---|---|---|---|
| A40 `/admin/tarifs` : frais de déplacement (F13 B) | `admin:pricing.manage` | `GET /v1/admin/travel-fees` (version en vigueur) | Enregistrer une nouvelle version → `PUT /v1/admin/travel-fees` |
| A41 `/admin/diffusion` : zones, vagues, relance, arrivée (F14) | `admin:dispatch.manage` | `GET /v1/admin/dispatch-settings` | Enregistrer une nouvelle version → `PUT /v1/admin/dispatch-settings` |
| A42 `/admin/devis` : délais des devis (F15) | `admin:quote.manage` | `GET /v1/admin/quote-settings` | Enregistrer une nouvelle version → `PUT /v1/admin/quote-settings` |

Chaque enregistrement crée une version (auditée) qui s'applique aux opérations suivantes : la page le rappelle avant de confirmer.

Prévu : paiements et remboursements (F17), litiges et conversations (F24), indicateurs (F29).
