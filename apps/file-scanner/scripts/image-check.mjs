// Essai de l'image en CI (ci.yml) : le ClamAV de l'image démarre avec clamav/clamd.conf et rend les deux verdicts.
// Lancé dans le conteneur, à côté de dist/ ; la signature d'essai remplace celles de ClamAV.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { Clamd } from './dist/clamd.js';

const MARKER = 'kitchn-fichier-piege-pour-essai';
await mkdir('/tmp/clamav-db', { recursive: true });
await writeFile('/tmp/clamav-db/essai.ndb', `Essai.CI:0:*:${Buffer.from(MARKER).toString('hex')}\n`);

const daemon = spawn('clamd', ['--foreground', '--config-file=clamav/clamd.conf'], { stdio: 'inherit' });
const clamd = new Clamd('/tmp/clamd.sock');
let failure = 'clamd ne démarre pas en 30 s';
for (let i = 0; i < 60 && daemon.exitCode === null; i++) {
  if (await clamd.ping()) {
    const clean = await clamd.scan(Buffer.from('%PDF-1.4\nun document ordinaire\n'));
    const infected = await clamd.scan(Buffer.from(`%PDF-1.4\n${MARKER}\n`));
    failure = clean.status === 'CLEAN' && infected.status === 'INFECTED' ? '' : JSON.stringify({ clean, infected });
    break;
  }
  await sleep(500);
}
daemon.kill();
console.log(failure || 'ClamAV : fichier sain accepté, fichier piégé détecté');
process.exit(failure ? 1 : 0);
