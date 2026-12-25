import { randomBytes } from "node:crypto";

import { defineConfig } from "@playwright/test";

// Parcours complets contre les régressions (e2e/README.md) : vraie API, vraie base de test, vrai navigateur.
// Prérequis : `npm run build` dans apps/api et apps/web, DATABASE_URL vers une base PostgreSQL locale jetable.

const API_PORT = Number(process.env.E2E_API_PORT ?? 3310);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3311);
process.env.E2E_API_URL = `http://127.0.0.1:${API_PORT}`;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "*.e2e.ts",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: Boolean(process.env.CI),
  // Pas de nouvel essai : un parcours qui ne passe qu'une fois sur deux est une panne à corriger
  retries: 0,
  fullyParallel: true,
  workers: 2,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    viewport: { width: 360, height: 780 },
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
    actionTimeout: 10_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node ../web/e2e/start-api.mjs",
      cwd: "../api",
      url: `http://127.0.0.1:${API_PORT}/health`,
      timeout: 120_000,
      env: {
        PORT: String(API_PORT),
        JWT_SECRET: randomBytes(48).toString("hex"),
        AUTH_RATE_LIMIT: "1000",
        REALTIME_ENABLED: "true", // sans Redis : diffusion dans le processus
      },
    },
    {
      command: `npx next start -p ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/api/health`,
      timeout: 60_000,
      env: { API_URL: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});
