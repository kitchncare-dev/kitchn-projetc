// Copie dans public/vendor/ les fichiers de bibliothèques chargés par une adresse que le bundler ne suit pas :
// - le worker de MapLibre GL (mini-carte du technicien, ADR 0015), nommé avec sa version pour que le cache du
//   navigateur se renouvelle à chaque mise à jour ;
// - le lecteur de codes zxing-wasm (plaques signalétiques, ADR 0030) et son worker.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scripts = dirname(fileURLToPath(import.meta.url));
const modules = join(scripts, "..", "node_modules");
const target = join(scripts, "..", "public", "vendor");

const maplibre = join(modules, "maplibre-gl");
const { version } = JSON.parse(readFileSync(join(maplibre, "package.json"), "utf8"));
mkdirSync(target, { recursive: true });
for (const file of readdirSync(target)) if (file.startsWith("maplibre-gl-worker")) rmSync(join(target, file));
copyFileSync(join(maplibre, "dist", "maplibre-gl-worker.mjs"), join(target, `maplibre-gl-worker-${version}.mjs`));

const zxing = join(modules, "zxing-wasm", "dist");
mkdirSync(join(target, "zxing"), { recursive: true });
copyFileSync(join(zxing, "iife", "reader", "index.js"), join(target, "zxing", "reader.js"));
copyFileSync(join(zxing, "reader", "zxing_reader.wasm"), join(target, "zxing", "zxing_reader.wasm"));
copyFileSync(join(scripts, "plate-code-worker.js"), join(target, "zxing", "worker.js"));
