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
});
