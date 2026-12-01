import { ServiceUnavailableException } from '@nestjs/common';
import type { PrismaService } from '../core/database/prisma.service.js';
import { DatabaseHealthService } from './database-health.service.js';

function serviceReturning(
  query: () => Promise<{ ok: boolean }[]>,
): DatabaseHealthService {
  const prisma = {
    client: { $queryRaw: vi.fn(query) },
  } as unknown as PrismaService;
  const service = new DatabaseHealthService(prisma);
  vi.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
  return service;
}

describe('DatabaseHealthService', () => {
  it('renvoie OK quand la requête confirme les droits de l’API', async () => {
    await expect(
      serviceReturning(async () => [{ ok: true }]).check(),
    ).resolves.toEqual({
      status: 'OK',
    });
  });

  it('renvoie 503 quand l’utilisateur n’a pas les droits app_runtime', async () => {
    await expect(
      serviceReturning(async () => [{ ok: false }]).check(),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('renvoie 503 sans détail technique quand la base est injoignable', async () => {
    const error = await serviceReturning(async () => {
      throw new Error('connect ECONNREFUSED 10.20.0.3:5432');
    })
      .check()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getResponse()).toEqual({
      detail: 'Base de données indisponible',
      code: 'database_unavailable',
    });
  });
});
