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

  it('capture automatique : jamais en maintenance ; sans référence, seulement sans incident en cours', async () => {
    const ctx = setup();
    ctx.repository.maintenance = true;
    expect((await ctx.service.captureAuto(now)).notAttempted).toBe('maintenance');
    ctx.repository.maintenance = null;
    expect((await ctx.service.captureAuto(now)).notAttempted).toBe('maintenance_unreadable');
    ctx.repository.maintenance = false;
    // Même un incident ancien, jamais résolu, empêche de créer une première référence
    ctx.repository.incidents.set('inc-1', { state: 'FIRING', lastEventAt: new Date('2026-12-10T05:00:00Z') } as never);
    expect((await ctx.service.captureAuto(now)).skipped['my-web-app']).toBe('incident_open');
    expect(ctx.repository.baselines.size).toBe(0);
  });

  it('capture automatique : jamais pendant qu’une action est en cours ou en vérification', async () => {
    const { service, repository } = setup();
    repository.actions.set('a1', {
      id: 'a1',
      incidentId: 'inc-1',
      runbook: 'scale_cloud_run',
      target: 'my-web-app',
      status: 'verifying',
      createdAt: now,
      lockedUntil: new Date(now.getTime() + 45 * 60_000),
      humanConfirmed: true,
    });
    expect(await service.captureAuto(now)).toMatchObject({ notAttempted: 'action_in_verification' });
    expect(await repository.readBaseline('my-web-app')).toBeNull();
  });

  it('capture automatique : ne remplace jamais une référence par une configuration différente (panne qui dure)', async () => {
    for (const by of ['auto', 'owner'] as const) {
      const ctx = setup('INGRESS_TRAFFIC_INTERNAL_ONLY');
      const previous = {
        service: 'my-web-app',
        ingress: 'INGRESS_TRAFFIC_ALL' as const,
        minInstances: 0,
        maxInstances: 5,
        capturedAt: new Date('2026-12-20T00:00:00Z'),
        by,
      };
      ctx.repository.baselines.set('my-web-app', previous);
      expect((await ctx.service.captureAuto(now)).skipped['my-web-app']).toBe('differs_from_baseline');
      expect(ctx.repository.baselines.get('my-web-app')).toEqual(previous);

      // Service conforme : la référence est reconfirmée (date), avec son auteur d'origine
      const same = setup();
      same.repository.baselines.set('my-web-app', previous);
      await same.service.captureAuto(now);
      expect(same.repository.baselines.get('my-web-app')).toEqual({ ...previous, capturedAt: now });
    }
  });

  it('capture du propriétaire (/valider) : remplace la référence, mais jamais en maintenance', async () => {
    const ctx = setup('INGRESS_TRAFFIC_INTERNAL_ONLY');
    ctx.repository.maintenance = true;
    expect((await ctx.service.captureByOwner(now)).notAttempted).toBe('maintenance');
    ctx.repository.maintenance = false;
    // Le propriétaire peut fixer une nouvelle configuration, même pendant un incident
    ctx.repository.incidents.set('inc-1', { state: 'FIRING' } as never);
    const report = await ctx.service.captureByOwner(now);
    expect(report.saved['my-web-app']).toEqual({ ingress: 'INGRESS_TRAFFIC_INTERNAL_ONLY', minInstances: 0, maxInstances: 5 });
    expect(ctx.repository.baselines.get('my-web-app')).toMatchObject({ ingress: 'INGRESS_TRAFFIC_INTERNAL_ONLY', by: 'owner' });
  });
});
