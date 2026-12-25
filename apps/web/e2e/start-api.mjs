// Prépare la base de test (migrations, rôle soumis à la RLS), puis lance l'API compilée. Exécuté depuis apps/api.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname))
  throw new Error("Parcours refusés : DATABASE_URL doit désigner une base de test locale.");

execFileSync("npx", ["--no-install", "prisma", "migrate", "deploy"], { stdio: "inherit" });

// Même rôle que les tests e2e de l'API (apps/api/test/global-setup.ts)
const require = createRequire(pathToFileURL(`${process.cwd()}/package.json`));
const pg = require("pg");
const client = new pg.Client({ host: url.hostname, port: Number(url.port || 5432), user: url.username, database: url.pathname.slice(1) });
await client.connect();
await client.query(`DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'e2e_runtime') THEN CREATE ROLE e2e_runtime LOGIN; END IF;
END $$`);
await client.query("GRANT app_runtime TO e2e_runtime");
await client.end();

url.username = "e2e_runtime";
process.env.DATABASE_URL = url.toString();
await import(pathToFileURL(`${process.cwd()}/dist/main.js`).href);
