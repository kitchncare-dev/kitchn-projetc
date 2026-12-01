# 0001 : Architecture générale

- **Date** : 2026-11
- **Statut** : acceptée

## Contexte
Application web développée en grande partie par des agents IA, par une équipe d'une personne, avec des coûts faibles et sans serveur à administrer.

## Décision
- **Cloud Run** pour l'API et le front (deux services `my-api` et `my-web-app`) : pas de serveur à gérer, facturation à l'usage.
- **NestJS** (TypeScript, Node 24) pour l'API, détaillé dans `0003-stack-marketplace.md`. L'API FastAPI actuellement dans `apps/api` n'est qu'une API de test de la chaîne de déploiement : elle sera remplacée (F01).
- **Next.js 16** pour le front, appels à l'API uniquement côté serveur (`API_URL` jamais exposée au navigateur).
- **Cloud SQL PostgreSQL 16**, joignable seulement par l'API, sur un réseau privé (`0005-reseau-prive-cloud-sql.md`).
- **Deux projets Google Cloud** séparés (dev et prod), infrastructure en **Terraform** appliquée à la main.
- **GitHub Actions** pour la CI, le déploiement et les agents ; authentification vers Google Cloud par **Workload Identity Federation** (aucune clé).
- Les agents n'ont **aucun accès** à Google Cloud ; la production exige une approbation humaine.

## Conséquences
- Le déploiement passe toujours par `deploy.yml`, jamais par un agent.
- Kubernetes et les runners auto-hébergés ne sont envisagés que si un besoin réel apparaît.

## Suite
La stack de production est précisée par `0003-stack-marketplace.md` ; l'accès à la base par `0005-reseau-prive-cloud-sql.md` et `0006-acces-base-moindre-privilege.md`.

## Modèle pour les décisions suivantes
Copier ce fichier sous `000N-<titre>.md` avec les rubriques Contexte, Décision, Conséquences.
