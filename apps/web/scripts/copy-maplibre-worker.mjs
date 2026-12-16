// Copie le worker de MapLibre GL dans public/vendor/ (mini-carte du technicien, ADR 0015).
// Le module principal le charge par une URL calculée, que le bundler ne suit pas : on le sert donc comme fichier
// statique, nommé avec sa version pour que le cache du navigateur se renouvelle à chaque mise à jour.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = join(root, "node_modules", "maplibre-gl");
const { version } = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
const target = join(root, "public", "vendor");

mkdirSync(target, { recursive: true });
for (const file of readdirSync(target)) if (file.startsWith("maplibre-gl-worker")) rmSync(join(target, file));
copyFileSync(join(pkg, "dist", "maplibre-gl-worker.mjs"), join(target, `maplibre-gl-worker-${version}.mjs`));
