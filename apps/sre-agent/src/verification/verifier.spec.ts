import type { ExecutionResult } from '../approvals/workflow-executor.js';
import type { Collectors, MetricSeries } from '../diagnostics/collectors.js';
import type { IncidentRecord } from '../incidents/incident.js';
import { InMemoryIncidentRepository } from '../incidents/repository.js';
import type { Notification, Notifier } from '../notify/bridge-notifier.js';
import { MemoryLogger } from '../observability/logger.js';
import type { ActionRecord } from '../policy/engine.js';
import { fakeCloudRunConfig, fakeCloudSql, fakeCollectors, repoPolicies } from '../testing/fakes.js';
import { judge, VerificationService, type Evidence } from './verifier.js';

const thresholds = repoPolicies().thresholds.verification;
const finishedAt = new Date('2026-12-22T10:00:00Z');
const minutes = (n: number) => new Date(finishedAt.getTime() + n * 60_000);
const DEADLINE = thresholds.deadline_minutes;
const EXECUTION = 'projects/aiops/locations/europe-west1/workflows/sre-cloud-run-rollback/executions/e1';

function incident(overrides: Partial<IncidentRecord> = {}): IncidentRecord {
  return {
    id: 'inc-1',
    sourceIncidentId: 'src-1',
    state: 'RESOLVED',
    project: 'app-dev',
    policyName: "[dev] Erreurs serveur de l'API",
    conditionName: null,
    severity: 'ERROR',
    summary: null,
    resourceType: 'cloud_run_revision',
    resourceLabels: {},
    documentation: null,
    openedAt: new Date('2026-12-22T09:40:00Z'),
    resolvedAt: minutes(4),
    lastEventAt: minutes(4),
    eventCount: 2,
    reopenCount: 0,
    decision: 'observation_only',
    diagnosisStatus: 'done',
    diagnosisId: null,
    updatedAt: minutes(4),
    ...overrides,
  };
}

function action(overrides: Partial<ActionRecord> = {}): ActionRecord {
  return {
    id: 'inc-1-rollback_cloud_run',
    incidentId: 'inc-1',
    runbook: 'rollback_cloud_run',
    target: 'my-web-app',
    status: 'verifying',
    createdAt: new Date('2026-12-22T09:50:00Z'),
    lockedUntil: minutes(DEADLINE),
    humanConfirmed: true,
    parameters: { revision: 'my-web-app-00042-abc' },
    executionName: EXECUTION,
    finishedAt,
    reopenCountAtFinish: 0,
    ...overrides,
  };
}

const rolledBack = () =>
  Promise.resolve([
    { name: 'my-web-app-00043-xyz', createdAt: '2026-12-19T09:55:00Z', trafficPercent: 0, ready: true },
    { name: 'my-web-app-00042-abc', createdAt: '2026-12-18T16:00:00Z', trafficPercent: 100, ready: true },
  ]);
const traffic = (ok: number, errors: number) => (): Promise<MetricSeries[]> =>
  Promise.resolve([
    { responseClass: '2xx', periodMinutes: 5, points: [{ end: minutes(10).toISOString(), count: ok }] },
    { responseClass: '5xx', periodMinutes: 5, points: [{ end: minutes(10).toISOString(), count: errors }] },
  ]);

class TextNotifier implements Notifier {
  readonly sent: string[] = [];
  notify(n: Notification): Promise<void> {
    this.sent.push(n.text);
    return Promise.resolve();
  }
}

function setup(options: { collectors?: Partial<Collectors>; execution?: ExecutionResult; at?: Date } = {}) {
  const repository = new InMemoryIncidentRepository();
  repository.maintenance = false;
  repository.incidents.set('inc-1', incident());
  const notifier = new TextNotifier();
  const logger = new MemoryLogger();
  let now = options.at ?? minutes(20);
  const service = new VerificationService({
    repository,
    executor: { status: () => Promise.resolve(options.execution ?? { state: 'succeeded', detail: 'ok', endedAt: minutes(0) }) },
    collectors: fakeCollectors({ revisions: rolledBack, requestCounts: traffic(500, 3), ...options.collectors }),
    logger,
    notifier,
    thresholds,
    project: 'app-dev',
    region: 'europe-west9',
    now: () => now,
  });
  return {
    repository,
    notifier,
    logger,
    service,
    setNow: (d: Date) => (now = d),
    status: () => repository.actions.get('inc-1-rollback_cloud_run')?.status,
  };
}

describe('Vérification après action : verdict', () => {
  const proven: Evidence = { changeInPlace: true, incident: incident(), related: [], requests: { total: 500, errors: 3 } };

  it('preuves complètes après la stabilisation : prouvé ; avant : attendre', () => {
    expect(judge(action(), proven, minutes(20), thresholds)).toEqual({ outcome: 'proven' });
    // Résolu à +4 min : stable seulement à +14 min
    expect(judge(action(), proven, minutes(12), thresholds)).toEqual({ outcome: 'wait' });
  });

  it('pas de trafic : le taux d’erreur ne prouve rien, l’incident décide', () => {
    expect(judge(action(), { ...proven, requests: { total: 3, errors: 3 } }, minutes(20), thresholds)).toEqual({ outcome: 'proven' });
  });

  it('changement absent ou rechute : échec immédiat', () => {
    expect(judge(action(), { ...proven, changeInPlace: false }, minutes(6), thresholds)).toEqual({
      outcome: 'failed',
      reason: 'change_not_in_place',
    });
    expect(judge(action(), { ...proven, incident: incident({ reopenCount: 1 }) }, minutes(6), thresholds)).toEqual({
      outcome: 'failed',
      reason: 'relapse',
    });
  });

  it('rechute sous un nouvel identifiant Monitoring : échec ; autre incident lié déjà en cours : rien n’est prouvé', () => {
    const again = incident({ id: 'inc-2', state: 'FIRING', resolvedAt: null, openedAt: minutes(7) });
    expect(judge(action(), { ...proven, related: [again] }, minutes(8), thresholds)).toEqual({ outcome: 'failed', reason: 'relapse' });
    const before = incident({ id: 'inc-0', state: 'FIRING', resolvedAt: null, openedAt: minutes(-30) });
    expect(judge(action(), { ...proven, related: [before] }, minutes(20), thresholds)).toEqual({ outcome: 'wait' });
    expect(judge(action(), { ...proven, related: [before] }, minutes(DEADLINE), thresholds)).toMatchObject({ reason: 'still_firing' });
    expect(judge(action(), { ...proven, related: null }, minutes(20), thresholds)).toEqual({ outcome: 'wait' });
  });

  it('à l’échéance sans preuve : la raison la plus parlante', () => {
    const late = minutes(DEADLINE);
    expect(judge(action(), { ...proven, incident: incident({ state: 'FIRING', resolvedAt: null }) }, late, thresholds)).toMatchObject({
      reason: 'still_firing',
    });
    expect(judge(action(), { ...proven, requests: { total: 100, errors: 40 } }, late, thresholds)).toMatchObject({ reason: 'errors_high' });
    expect(judge(action(), { ...proven, requests: null }, late, thresholds)).toMatchObject({ reason: 'inconclusive' });
    expect(judge(action(), { ...proven, changeInPlace: null }, late, thresholds)).toMatchObject({ reason: 'inconclusive' });
    expect(judge(action(), { ...proven, incident: null }, late, thresholds)).toMatchObject({ reason: 'inconclusive' });
    // Avant l'échéance, les mêmes situations attendent le top suivant
    expect(judge(action(), { ...proven, requests: null }, minutes(30), thresholds)).toEqual({ outcome: 'wait' });
  });
});

describe('Vérification après action : balayage', () => {
  it('rétabli : succeeded, verrou libéré, un seul message même si le top est rejoué', async () => {
    const ctx = setup();
    ctx.repository.actions.set('inc-1-rollback_cloud_run', action());
    expect(await ctx.service.sweep()).toEqual({ checked: 1, succeeded: 1, failed: 0 });
    expect(ctx.status()).toBe('succeeded');
    expect(ctx.repository.actions.get('inc-1-rollback_cloud_run')?.lockedUntil).toEqual(minutes(20));
    expect(await ctx.service.sweep()).toEqual({ checked: 0, succeeded: 0, failed: 0 });
    expect(ctx.notifier.sent).toHaveLength(1);
    expect(ctx.notifier.sent[0]).toContain('rétablissement vérifié');
  });

  it('trop tôt (avant settle_minutes) : rien n’est lu ni écrit', async () => {
    let reads = 0;
    const ctx = setup({
      at: minutes(2),
      collectors: {
        revisions: () => {
          reads += 1;
          return rolledBack();
        },
      },
    });
    ctx.repository.actions.set('inc-1-rollback_cloud_run', action());
    await ctx.service.sweep();
    expect(reads).toBe(0);
    expect(ctx.status()).toBe('verifying');
  });

  it('incident toujours ouvert : attente, puis échec à l’échéance, propriétaire prévenu', async () => {
    const ctx = setup();
    ctx.repository.incidents.set('inc-1', incident({ state: 'FIRING', resolvedAt: null }));
    ctx.repository.actions.set('inc-1-rollback_cloud_run', action());
    await ctx.service.sweep();
    expect(ctx.status()).toBe('verifying');
    expect(ctx.notifier.sent).toHaveLength(0);
    ctx.setNow(minutes(DEADLINE));
    expect(await ctx.service.sweep()).toMatchObject({ failed: 1 });
    expect(ctx.status()).toBe('verification_failed');
    expect(ctx.notifier.sent[0]).toContain("l'incident est toujours ouvert");
    expect(ctx.notifier.sent[0]).toContain('Aucune autre action automatique');
    expect(ctx.logger.entries.find((e) => e.event === 'verification_failed')?.severity).toBe('ERROR');
  });

  it('rechute pendant la vérification : échec aussitôt', async () => {
    const ctx = setup({ at: minutes(8) });
    ctx.repository.incidents.set('inc-1', incident({ reopenCount: 1, state: 'FIRING', resolvedAt: null }));
    ctx.repository.actions.set('inc-1-rollback_cloud_run', action());
    await ctx.service.sweep();
    expect(ctx.status()).toBe('verification_failed');
    expect(ctx.notifier.sent[0]).toContain('rechute');
  });

  it('nouvel incident de la même alerte après l’action (balayage) : rechute', async () => {
    const ctx = setup();
    ctx.repository.incidents.set('inc-2', incident({ id: 'inc-2', sourceIncidentId: 'src-2', state: 'FIRING', resolvedAt: null, openedAt: minutes(12) }));
    ctx.repository.actions.set('inc-1-rollback_cloud_run', action());
    await ctx.service.sweep();
    expect(ctx.status()).toBe('verification_failed');
    expect(ctx.notifier.sent[0]).toContain('rechute');
  });

  it('les erreurs d’avant l’action ne comptent pas : point à cheval écarté, on attend une mesure propre', async () => {
    // Seul point : [+3 min, +8 min], commence avant la fin de settle_minutes (+5 min) : 100 % de 5xx ignorés
    const ctx = setup({
      at: minutes(8),
      collectors: {
        requestCounts: () => Promise.resolve([{ responseClass: '5xx', periodMinutes: 5, points: [{ end: minutes(8).toISOString(), count: 900 }] }]),
      },
    });
    ctx.repository.actions.set('inc-1-rollback_cloud_run', action());
    await ctx.service.sweep();
    expect(ctx.status()).toBe('verifying');
    expect(ctx.logger.entries.find((e) => e.event === 'verification_checked')?.fields).toMatchObject({ requests: null });
  });

  it('métriques illisibles : on réessaie, puis « inconclusive » à l’échéance', async () => {
    const ctx = setup({ collectors: { requestCounts: () => Promise.reject(new Error('503')) } });
    ctx.repository.actions.set('inc-1-rollback_cloud_run', action());
    await ctx.service.sweep();
    expect(ctx.status()).toBe('verifying');
    ctx.setNow(minutes(DEADLINE + 1));
    await ctx.service.sweep();
    expect(ctx.status()).toBe('verification_failed');
    expect(ctx.notifier.sent[0]).toContain('preuves illisibles');
  });

  it('nombre d’instances non appliqué : échec immédiat (scale_cloud_run)', async () => {
    const ctx = setup({ collectors: { cloudRunConfig: () => Promise.resolve(fakeCloudRunConfig({ minInstances: 0 })) } });
    ctx.repository.actions.set(
      'inc-1-rollback_cloud_run',
      action({ runbook: 'scale_cloud_run', parameters: { min_instances: 2 } }),
    );
    await ctx.service.sweep();
    expect(ctx.status()).toBe('verification_failed');
    expect(ctx.notifier.sent[0]).toContain("n'est pas en place");
  });

  it('redémarrage : prouvé par une révision créée depuis la proposition', async () => {
    const serving = (createdAt: string) => () =>
      Promise.resolve([{ name: 'my-api-worker-00044-new', createdAt, trafficPercent: 100, ready: true }]);
    const restart = action({ runbook: 'restart_cloud_run', target: 'my-api-worker', parameters: {} });
    const done = setup({ collectors: { revisions: serving('2026-12-22T09:58:00Z') } });
    done.repository.actions.set('inc-1-rollback_cloud_run', restart);
    await done.service.sweep();
    expect(done.status()).toBe('succeeded');
    const unchanged = setup({ collectors: { revisions: serving('2026-12-22T09:00:00Z') } });
    unchanged.repository.actions.set('inc-1-rollback_cloud_run', restart);
    await unchanged.service.sweep();
    expect(unchanged.status()).toBe('verification_failed');
  });

  it('job relancé : son succès suffit, même si l’alerte ne s’est pas encore refermée', async () => {
    const execution = (status: 'succeeded' | 'running' | 'failed', createdAt = '2026-12-22T09:55:00Z') => () =>
      Promise.resolve({ latestExecution: { createdAt, completedAt: null, status }, recentExecutions: [] });
    const verdictOf = async (cloudRunJob: Collectors['cloudRunJob']) => {
      const ctx = setup({ collectors: { cloudRunJob } });
      ctx.repository.incidents.set('inc-1', incident({ state: 'FIRING', resolvedAt: null }));
      ctx.repository.actions.set('inc-1-rollback_cloud_run', action({ runbook: 'run_cloud_run_job', target: 'file-scanner-signatures', parameters: {} }));
      await ctx.service.sweep();
      return ctx.status();
    };
    expect(await verdictOf(execution('succeeded'))).toBe('succeeded');
    expect(await verdictOf(execution('running'))).toBe('verifying');
    expect(await verdictOf(execution('failed'))).toBe('verification_failed');
    // Succès d'avant la proposition : ce n'est pas notre relance
    expect(await verdictOf(execution('succeeded', '2026-12-22T06:00:00Z'))).toBe('verification_failed');
  });

  it('palier de la base : attendu pendant le redémarrage, prouvé une fois en place', async () => {
    const scale = action({ runbook: 'cloud_sql_scale', target: 'monapp-dev-db', parameters: { tier: 'db-g1-small' } });
    const verdictOf = async (state: string, tier: string) => {
      const ctx = setup({ collectors: { cloudSql: () => Promise.resolve(fakeCloudSql({ state, tier })), requestCounts: () => Promise.resolve([]) } });
      ctx.repository.actions.set('inc-1-rollback_cloud_run', scale);
      await ctx.service.sweep();
      return ctx.status();
    };
    expect(await verdictOf('RUNNABLE', 'db-g1-small')).toBe('succeeded');
    expect(await verdictOf('MAINTENANCE', 'db-g1-small')).toBe('verifying');
    expect(await verdictOf('RUNNABLE', 'db-f1-micro')).toBe('verification_failed');
  });

  it('mode maintenance : suspendue, puis « unverified » à l’échéance (pas un échec)', async () => {
    const ctx = setup();
    ctx.repository.maintenance = true;
    ctx.repository.actions.set('inc-1-rollback_cloud_run', action());
    await ctx.service.sweep();
    expect(ctx.status()).toBe('verifying');
    ctx.setNow(minutes(DEADLINE));
    await ctx.service.sweep();
    expect(ctx.status()).toBe('unverified');
    expect(ctx.notifier.sent[0]).toContain('mode maintenance');
  });

  it('workflow resté « running » (agent arrêté) : son issue est relue, puis la vérification démarre', async () => {
    const ctx = setup({ at: minutes(3) });
    ctx.repository.actions.set('inc-1-rollback_cloud_run', action({ status: 'running', finishedAt: null, reopenCountAtFinish: null }));
    await ctx.service.sweep();
    expect(ctx.repository.actions.get('inc-1-rollback_cloud_run')).toMatchObject({
      status: 'verifying',
      finishedAt: minutes(0),
      reopenCountAtFinish: 0,
      lockedUntil: minutes(DEADLINE),
    });
    ctx.setNow(minutes(20));
    await ctx.service.sweep();
    expect(ctx.status()).toBe('succeeded');
  });

  it('workflow en échec relu au balayage : failed, propriétaire prévenu', async () => {
    const ctx = setup({ execution: { state: 'failed', detail: 'FAILED cible refusée' } });
    ctx.repository.actions.set('inc-1-rollback_cloud_run', action({ status: 'running', finishedAt: null }));
    await ctx.service.sweep();
    expect(ctx.status()).toBe('failed');
    expect(ctx.notifier.sent[0]).toContain('échec du workflow');
  });

  it('état de l’exécution illisible : réessai tant que le verrou court, puis échec signalé', async () => {
    const ctx = setup({ at: minutes(10) });
    const service = new VerificationService({
      repository: ctx.repository,
      executor: { status: () => Promise.reject(new Error('404')) },
      collectors: fakeCollectors(),
      logger: ctx.logger,
      notifier: ctx.notifier,
      thresholds,
      project: 'app-dev',
      region: 'europe-west9',
      now: () => minutes(10),
    });
    ctx.repository.actions.set('inc-1-rollback_cloud_run', action({ status: 'running', finishedAt: null, lockedUntil: minutes(30) }));
    await service.sweep();
    expect(ctx.status()).toBe('running');
    expect(ctx.logger.events()).toContain('verification_error');
    ctx.repository.actions.set('inc-1-rollback_cloud_run', action({ status: 'running', finishedAt: null, lockedUntil: minutes(9) }));
    await service.sweep();
    expect(ctx.status()).toBe('failed');
    expect(ctx.notifier.sent[0]).toContain('illisible');
  });

  it('exécution inconnue : attente tant que le verrou court, puis échec signalé', async () => {
    const ctx = setup({ at: minutes(10) });
    ctx.repository.actions.set(
      'inc-1-rollback_cloud_run',
      action({ status: 'running', executionName: null, finishedAt: null, lockedUntil: minutes(30) }),
    );
    await ctx.service.sweep();
    expect(ctx.status()).toBe('running');
    ctx.setNow(minutes(31));
    await ctx.service.sweep();
    expect(ctx.status()).toBe('failed');
    expect(ctx.notifier.sent[0]).toContain('issue du workflow inconnue');
  });

  it('rien à vérifier : aucune écriture ni message', async () => {
    const ctx = setup();
    expect(await ctx.service.sweep()).toEqual({ checked: 0, succeeded: 0, failed: 0 });
    expect(ctx.notifier.sent).toHaveLength(0);
  });
});
