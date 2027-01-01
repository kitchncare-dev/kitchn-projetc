// Essai d'une image construite avec ENGINE=cpu : le vrai modèle lit une plaque inventée.
// node scripts/image-check.mjs <adresse du service> <image> <numéro de série attendu>
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const [origin, file, serial] = process.argv.slice(2);
for (let i = 0; i < 120; i++) {
  if (await fetch(`${origin}/health`).then((r) => r.ok, () => false)) break;
  await sleep(500);
}
const started = Date.now();
const response = await fetch(`${origin}/read`, { method: 'POST', body: await readFile(file) });
const fields = await response.json();
console.log(response.status, `${Date.now() - started} ms`, fields);
process.exit(response.ok && fields.serial_number === serial ? 0 : 1);
