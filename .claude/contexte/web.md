# Consignes pour le site (`apps/web`)

- **Avant d'écrire** : `apps/web/AGENTS.md`, la skill `kitchn-design`, et la page voisine déjà faite du même espace. Restaurateur : `app/(restaurateur)/` ; technicien : `app/technicien/` ; administration : `app/admin/(console)/`.
- Le site est **en grande partie fait** : cherche le composant existant (`components/`, `components/ui/`) avant d'en créer un.
- L'API est appelée côté serveur (`lib/api/`), le navigateur passe par `app/bff/`. Aucun jeton ni `API_URL` côté navigateur.
- Un bouton s'affiche selon `allowed_actions` ou les permissions renvoyées par l'API, jamais selon une règle recopiée.
- Pages connectées : ADR 0013 (cache, squelette, hors ligne, file de mutations). Ce qui prévient quelqu'un ou engage un prix se confirme en ligne.
- Quatre états : chargement, vide, erreur, succès. 360 px d'abord, sans défilement horizontal. Un seul bouton cuivre par écran.
- Un écran modifié met à jour son parcours dans `apps/web/e2e/` s'il en a un. Vérifie aussi l'écran d'en face : l'autre côté doit pouvoir continuer.
