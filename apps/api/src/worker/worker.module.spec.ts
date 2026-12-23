import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, vi } from 'vitest';
import { WorkerModule } from './worker.module.js';

/**
 * Le worker (service my-api-worker) charge des modules qui déclarent des contrôleurs : Nest résout aussi leurs
 * gardes et intercepteurs. Une dépendance absente fait échouer le démarrage avant l'ouverture du port de santé,
 * et Cloud Run arrête l'instance (« STARTUP TCP probe failed »). Les tests e2e ne construisent que l'API.
 */
describe('WorkerModule', () => {
  // Adresse factice : construire les modules n'ouvre aucune connexion (Prisma se connecte à l'initialisation).
  beforeEach(() => {
    vi.stubEnv('DATABASE_URL', 'postgresql://app@127.0.0.1:1/app?schema=app');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('se construit sans dépendance manquante', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule],
    }).compile();
    expect(moduleRef.get(WorkerModule)).toBeInstanceOf(WorkerModule);
    await moduleRef.close();
  });

  // Variables du service my-api-worker (infra/modules/app/notifications.tf), valeurs factices : le worker n'a
  // ni JWT_SECRET ni MFA_ENCRYPTION_KEY, réservées à l'API. Un module qui les exige ne doit pas y être chargé.
  it('se construit avec les seules variables du worker sur Cloud Run', async () => {
    vi.stubEnv('ENV', 'dev');
    vi.stubEnv('APP_PROCESS', 'worker');
    vi.stubEnv('JWT_SECRET', '');
    vi.stubEnv('MFA_ENCRYPTION_KEY', '');
    vi.stubEnv('FILES_BUCKET', 'files-test');
    vi.stubEnv('VIDEO_UPLOADS_BUCKET', 'video-uploads-test');
    vi.stubEnv(
      'VIDEO_JOB',
      'projects/kitchn-test/locations/europe-west9/jobs/my-api-video',
    );
    vi.stubEnv('REDIS_HOST', '127.0.0.1');
    vi.stubEnv('FILE_SCANNER_URL', 'https://file-scanner.example.test');
    vi.stubEnv('REDIS_PORT', '1');
    vi.stubEnv('REDIS_AUTH', 'redis-auth-test');
    vi.stubEnv('MAIL_OUTBOX_KEY', 'x'.repeat(48));
    vi.stubEnv('WEB_APP_URL', 'https://web.example.test');
    vi.stubEnv('GOOGLE_MAPS_API_KEY', 'maps-key-test');
    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule],
    }).compile();
    expect(moduleRef.get(WorkerModule)).toBeInstanceOf(WorkerModule);
    await moduleRef.close();
  });
});
