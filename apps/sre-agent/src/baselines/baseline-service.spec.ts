import { describe, expect, it } from 'vitest';

import { InMemoryIncidentRepository } from '../incidents/repository.js';
import { MemoryLogger } from '../observability/logger.js';
import { fakeCloudRunConfig, fakeCollectors } from '../testing/fakes.js';
import { driftFromBaseline, restoreParameters, settingsOf } from './baseline.js';
import { BaselineService } from './baseline-service.js';

const now = new Date('2026-12-21T06:00:00Z');

function setup(ingress = 'INGRESS_TRAFFIC_ALL') {
  const repository = new InMemoryIncidentRepository();
  const logger = new MemoryLogger();
  const collectors = fakeCollectors({
    cloudRunConfig: (t) =>
      t.service === 'my-api'
        ? Promise.reject(new Error('lecture impossible'))
        : Promise.resolve(fakeCloudRunConfig({ ingress, minInstances: null, maxInstances: 5 })),
  });
  const service = new BaselineService({
    repository,
    collectors,
    logger,
    project: 'kitchn-dev',
    region: 'europe-west9',
    services: ['my-web-app', 'my-api'],
  });
  return { repository, logger, service };
}

describe('Configuration de référence', () => {
  it('lit les réglages : valeurs par défaut de Cloud Run, ingress inconnu refusé', () => {
    expect(settingsOf({ ingress: 'INGRESS_TRAFFIC_ALL', minInstances: null, maxInstances: null })).toEqual({
      ingress: 'INGRESS_TRAFFIC_ALL',
      minInstances: 0,
      maxInstances: 100,
    });
    expect(settingsOf({ ingress: 'INGRESS_TRAFFIC_EVERYWHERE', minInstances: 0, maxInstances: 1 })).toBeNull();
    expect(settingsOf({ ingress: null, minInstances: 0, maxInstances: 1 })).toBeNull();
    const base = { ingress: 'INGRESS_TRAFFIC_ALL' as const, minInstances: 0, maxInstances: 5 };
    expect(driftFromBaseline({ ...base, ingress: 'INGRESS_TRAFFIC_INTERNAL_ONLY' }, base)).toEqual(['ingress']);
    expect(restoreParameters(base)).toEqual({ ingress: 'INGRESS_TRAFFIC_ALL', min_instances: 0, max_instances: 5 });
  });

  it('capture automatique : enregistre les services lisibles, signale les autres', async () => {
    const { service, repository } = setup();
    const report = await service.captureAuto(now);
    expect(report.captured).toEqual(['my-web-app']);
    expect(Object.keys(report.skipped)).toEqual(['my-api']);
    expect(repository.baselines.get('my-web-app')).toMatchObject({ ingress: 'INGRESS_TRAFFIC_ALL', minInstances: 0, maxInstances: 5, by: 'auto' });
  });

  it('capture automatique : jamais en maintenance, maintenance illisible ou incident en cours', async () => {
    const ctx = setup();
    ctx.repository.maintenance = true;
    expect((await ctx.service.captureAuto(now)).notAttempted).toBe('maintenance');
    ctx.repository.maintenance = null;
    expect((await ctx.service.captureAuto(now)).notAttempted).toBe('maintenance_unreadable');
    ctx.repository.maintenance = false;
    ctx.repository.incidents.set('inc-1', { state: 'FIRING', lastEventAt: new Date('2026-12-21T05:00:00Z') } as never);
    expect((await ctx.service.captureAuto(now)).notAttempted).toBe('incident_open');
    // Un incident jamais résolu depuis plus de 24 h ne bloque plus la capture
    ctx.repository.incidents.set('inc-1', { state: 'FIRING', lastEventAt: new Date('2026-12-19T05:00:00Z') } as never);
    expect((await ctx.service.captureAuto(now)).captured).toEqual(['my-web-app']);
  });

  it('la capture automatique ne remplace jamais une référence du propriétaire par une autre configuration', async () => {
    const ctx = setup('INGRESS_TRAFFIC_INTERNAL_ONLY');
    const owner = {
      service: 'my-web-app',
      ingress: 'INGRESS_TRAFFIC_ALL' as const,
      minInstances: 0,
      maxInstances: 5,
      capturedAt: new Date('2026-12-20T00:00:00Z'),
      by: 'owner' as const,
    };
    ctx.repository.baselines.set('my-web-app', owner);
    expect((await ctx.service.captureAuto(now)).skipped['my-web-app']).toBe('differs_from_owner_baseline');
    expect(ctx.repository.baselines.get('my-web-app')).toEqual(owner);

    // Service conforme : la référence du propriétaire est reconfirmée (date), elle reste la sienne
    const same = setup();
    same.repository.baselines.set('my-web-app', owner);
    await same.service.captureAuto(now);
    expect(same.repository.baselines.get('my-web-app')).toEqual({ ...owner, capturedAt: now });
  });

  it('capture du propriétaire (/valider) : remplace la référence, mais jamais en maintenance', async () => {
    const ctx = setup('INGRESS_TRAFFIC_INTERNAL_ONLY');
    ctx.repository.maintenance = true;
    expect((await ctx.service.captureByOwner(now)).notAttempted).toBe('maintenance');
    ctx.repository.maintenance = false;
    await ctx.service.captureByOwner(now);
    expect(ctx.repository.baselines.get('my-web-app')).toMatchObject({ ingress: 'INGRESS_TRAFFIC_INTERNAL_ONLY', by: 'owner' });
  });
});
