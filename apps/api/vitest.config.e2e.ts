import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['test/global-setup.ts'],
    // Sans base réelle, le client Prisma reçoit une adresse factice (aucune connexion n'est ouverte).
    env: {
      DATABASE_URL:
        process.env.DATABASE_URL ?? 'postgresql://localhost:5432/absente',
      E2E_HAS_DATABASE: process.env.DATABASE_URL ? '1' : '',
      // Pas de JWT_SECRET : hors de Cloud Run, l'API génère une clé aléatoire par processus.
      // Limitation des tentatives relâchée pour enchaîner les scénarios de test.
      AUTH_RATE_LIMIT: '1000',
    },
  },
});
