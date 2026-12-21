import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { MemoryVideoSourceStorage } from '../src/modules/files/video-source-storage.js';

/** ffmpeg présent sur la machine de test : sinon, les conversions réelles sont ignorées (le job l'embarque). */
export const HAS_FFMPEG = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

/** Courte vidéo MOV (mire de 2 s, portrait, avec son) générée par ffmpeg. */
export function sampleVideo(): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'video-e2e-'));
  try {
    const path = join(dir, 'sample.mov');
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=240x426:rate=30:duration=2',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=2',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-c:a',
      'aac',
      '-f',
      'mov',
      path,
    ]);
    return readFileSync(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Source factice (sans ffmpeg) : la conversion échouera, la route d'envoi est quand même vérifiée. */
export const FAKE_VIDEO = Buffer.concat([
  Buffer.from([0, 0, 0, 0x18]),
  Buffer.from('ftypqt  vidéo factice'),
]);

/**
 * Envoi d'une vidéo comme le navigateur : préparation par l'API, dépôt direct de la source (ici, stockage en
 * mémoire), puis fin d'envoi. Renvoie la réponse de la fin d'envoi.
 */
export async function sendVideo(
  http: () => TestAgent,
  sources: MemoryVideoSourceStorage,
  path: string,
  auth: { Authorization: string },
  data: Buffer,
  completeBody: Record<string, unknown> = {},
): Promise<{ uploadId: string; complete: request.Response }> {
  const prepared = await http()
    .post(`${path}/videos`)
    .set(auth)
    .send({
      file_name: 'fuite.mov',
      content_type: 'video/quicktime',
      size_bytes: data.length,
    })
    .expect(201);
  const body = prepared.body as { upload_id: string; upload_url: string };
  const key = body.upload_url.replace('memory://uploads/', '');
  sources.put(key, data);
  const complete = await http()
    .post(`${path}/videos/${body.upload_id}/complete`)
    .set(auth)
    .send(completeBody);
  return { uploadId: body.upload_id, complete };
}
