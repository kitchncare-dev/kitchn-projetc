# Consignes pour l'API (`apps/api`)

- **Avant d'écrire** : `apps/api/AGENTS.md`, puis un module voisin déjà fait. Bons modèles : `modules/requests` (transitions, copies figées), `modules/messages` (deux côtés, worker), `modules/spare-parts` (liste paginée, import).
- Contrôleur → service → Prisma. Un module n'écrit pas dans les tables d'un autre : il appelle son service.
- Chaque route : accès déclaré, DTO d'entrée validé, DTO de sortie, documentation OpenAPI, erreurs `{detail, code}` en français.
- Une transition de statut est une action `POST /…/{id}/<verbe>`, jamais un `PATCH` du statut. Pense à la double action simultanée (409).
- Une écriture visible de l'autre côté prévient cet autre côté : notification (F12) et événement temps réel (ADR 0027), comme les écritures voisines.
- Un module chargé par le **worker** n'importe jamais `AuthModule` ni rien qui exige `JWT_SECRET` ou `MFA_ENCRYPTION_KEY`.
- Tests : unitaire à côté du code, e2e dans `apps/api/test/`, dont un test qu'une autre organisation reçoit 404. Un nouveau fichier e2e s'ajoute à `E2E_MODULES` (`scripts/e2e-affected.mjs`).
- Migration : générée puis complétée à la fin (droits, RLS, contraintes). Marche à suivre dans `apps/api/AGENTS.md`.
