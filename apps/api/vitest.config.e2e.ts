import { defineConfig } from 'vitest/config';
import { runtimeDatabaseUrl } from './test/runtime-url.js';

const ownerUrl = process.env.DATABASE_URL;

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    // Migrations, contrôle du schéma et création du rôle e2e_runtime, avec l'adresse du propriétaire
    globalSetup: ['test/global-setup.ts'],
    env: {
      // L'API de test se connecte comme en production : rôle membre de app_runtime, soumis à la RLS.
      // Sans base réelle, le client Prisma reçoit une adresse factice (aucune connexion n'est ouverte).
      DATABASE_URL: ownerUrl
        ? runtimeDatabaseUrl(ownerUrl)
        : 'postgresql://localhost:5432/absente',
      // Adresse du propriétaire, pour les tests qui inspectent la base (droits, migrations)
      E2E_OWNER_DATABASE_URL: ownerUrl ?? '',
      E2E_HAS_DATABASE: ownerUrl ? '1' : '',
      // Pas de JWT_SECRET : hors de Cloud Run, l'API génère une clé aléatoire par processus.
      // Limitation des tentatives relâchée pour enchaîner les scénarios de test.
      AUTH_RATE_LIMIT: '1000',
    },
  },
});
