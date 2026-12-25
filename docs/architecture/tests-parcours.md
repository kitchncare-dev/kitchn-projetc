# Tests de parcours contre les régressions

Les tests de l'API vérifient les règles, mais aucun ne voyait qu'un **écran** induit en erreur ou perd un bouton. Les parcours (`apps/web/e2e/`) jouent une situation entière dans un vrai navigateur, à 360 px, avec les deux côtés : le restaurateur et le technicien.

## Ce qui est vérifié
À chaque étape, celui qui doit agir a son bouton, et l'autre lit ce qu'il attend. Une erreur JavaScript dans une page fait aussi échouer le parcours.

| Fichier | Parcours |
|---|---|
| `devis.e2e.ts` | Réparer maintenant jusqu'à la fin de l'intervention ; planifier, proposer puis choisir un créneau ; créneau proposé par le client, accepté par le technicien ; aucune réponse dans le délai, même suite ; refus et clôture |

À ajouter ensuite : création d'une demande et recherche d'un technicien, relance et annulation, messagerie avec photo, inscription et dossier du technicien.

## Règle
Un défaut signalé sur un écran devient d'abord un parcours **qui échoue**, puis la correction. Un écran modifié volontairement met à jour son parcours dans la même PR.

## Lancer
Une base PostgreSQL 16 + PostGIS **locale et jetable** (toute autre adresse est refusée), puis depuis la racine :

```bash
npm --prefix apps/api run build
npm --prefix apps/web run build
DATABASE_URL="postgresql://app@localhost:5432/app?schema=app" npm --prefix apps/web run test:e2e
```

En cas d'échec, `apps/web/test-results/` contient une capture et une trace pas à pas.

## Dans la CI
Pas encore branché : `.github/` est réservé à l'humain. Il faut un job `ci-parcours`, lancé quand l'API **ou** le front change, avec le même service PostgreSQL que `ci-api` : `npm ci` des deux applications, retrait du PostGIS préinstallé, compilation des deux, `npx playwright install --with-deps chromium`, `npm run test:e2e`, et envoi de `test-results/` en cas d'échec. Pour bloquer une fusion, le rendre obligatoire dans la protection de la branche `dev`.
