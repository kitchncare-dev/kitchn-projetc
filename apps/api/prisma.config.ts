// Configuration de la CLI Prisma (generate, migrate).
// DATABASE_URL n'est nécessaire que pour les commandes qui touchent une base (migrate) :
// en local et en CI, une base PostgreSQL de test ; sur Cloud Run, construite par scripts/migrate.mjs.
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? '',
  },
});
