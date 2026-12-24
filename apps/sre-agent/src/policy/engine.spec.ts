import { allowedTargets, DEFAULT_TARGETS, restartableServices, rollbackOnlyServices, runnableJobs, type TargetAllowlist } from '../llm/catalogue.js';
import { validateProposal, type ModelProposal } from '../llm/schemas.js';
import { proposalText, repoPolicies } from '../testing/fakes.js';
import { evaluate, type ActionRecord, type EngineInput } from './engine.js';
import type { AutonomyLevel, PolicySet } from './policy.js';

const now = new Date('2026-12-19T10:06:00Z');
const revisions = [
  { name: 'my-api-00043-xyz', createdAt: '2026-12-19T09:55:00Z', trafficPercent: 100, ready: true },
  { name: 'my-api-00042-abc', createdAt: '2026-12-18T16:00:00Z', trafficPercent: 0, ready: true },
];

function proposal(overrides: object = {}): ModelProposal {
  const targets = { ...DEFAULT_TARGETS, cloudSqlInstances: ['monapp-dev-db'] };
  const result = validateProposal(proposalText(overrides), targets, revisions.map((r) => r.name));
  if (!result.valid) throw new Error(`proposition de test invalide : ${result.reason}`);
  return result.proposal;
}

/** Règles du dépôt, avec l'environnement de dev et tous les runbooks certifiés au niveau voulu. */
function policiesAt(level: AutonomyLevel): PolicySet {
  const p = structuredClone(repoPolicies());
  const dev = p.environments.dev;
  if (dev) dev.autonomy_level = level;
  for (const r of Object.values(p.runbooks)) r.certified_level = level;
  return p;
}

function input(overrides: Partial<EngineInput> = {}): EngineInput {
  return {
    proposal: proposal(),
    incident: { id: 'inc-1', openedAt: new Date('2026-12-19T10:05:00Z') },
    env: 'dev',
    configLevel: 'L3',
    killSwitchEnabled: false,
    breaker: { open: false, resetAt: null },
    history: [],
    facts: { revisions, cloudSql: { state: 'RUNNABLE', tier: 'db-f1-micro', databaseVersion: 'POSTGRES_16' } },
    allowlist: { ...DEFAULT_TARGETS, cloudSqlInstances: ['monapp-dev-db'] },
    now,
    ...overrides,
  };
}

function action(overrides: Partial<ActionRecord> = {}): ActionRecord {
  return {
    id: 'inc-0-rollback_cloud_run',
    incidentId: 'inc-0',
    runbook: 'rollback_cloud_run',
    target: 'my-api',
    status: 'succeeded',
    createdAt: new Date('2026-12-19T08:00:00Z'),
    lockedUntil: new Date('2026-12-19T08:30:00Z'),
    humanConfirmed: false,
    ...overrides,
  };
}

const L3 = policiesAt('L3');

describe('Retour arrière du worker (dev seulement, ADR 0020)', () => {
  const workerRevisions = [
    { name: 'my-api-worker-00043-xyz', createdAt: '2026-12-19T09:55:00Z', trafficPercent: 100, ready: true },
    { name: 'my-api-worker-00042-abc', createdAt: '2026-12-18T16:00:00Z', trafficPercent: 0, ready: true },
  ];
  const allowlistOf = (env: string) => ({ ...DEFAULT_TARGETS, rollbackOnlyCloudRunServices: rollbackOnlyServices(env) });
  const validated = validateProposal(
    proposalText({ target: 'my-api-worker', parameters: { revision: 'my-api-worker-00042-abc' } }),
    allowlistOf('dev'),
    workerRevisions.map((r) => r.name),
  );
  if (!validated.valid) throw new Error(`proposition de test invalide : ${validated.reason}`);
  const rollback = validated.proposal;
  const workerInput = (env: 'dev' | 'staging' | 'prod', overrides: Partial<EngineInput> = {}) =>
    input({ env, proposal: rollback, allowlist: allowlistOf(env), facts: { revisions: workerRevisions, cloudSql: null }, ...overrides });

  it('exige toujours une approbation en dev, même au niveau L3', () => {
    expect(evaluate(workerInput('dev'), repoPolicies())).toMatchObject({ outcome: 'needs_approval', effectiveLevel: 'L2' });
    expect(evaluate(workerInput('dev'), L3).outcome).toBe('needs_approval');
  });

  it('refuse la cible en staging et en prod, même si leur niveau montait', () => {
    const policies = policiesAt('L3');
    for (const env of ['staging', 'prod'] as const) {
      const environment = policies.environments[env];
      if (environment) environment.autonomy_level = 'L3';
      expect(evaluate(workerInput(env), policies)).toMatchObject({ outcome: 'refused', rule: 'target' });
    }
  });

  it('refuse la cible si une seule des deux listes l\u2019autorise', () => {
    expect(evaluate(workerInput('dev', { allowlist: DEFAULT_TARGETS }), L3).rule).toBe('target');
    const policies = policiesAt('L3');
    const dev = policies.environments.dev;
    if (dev) dev.runbooks.rollback_cloud_run = ['my-api', 'my-web-app'];
    expect(evaluate(workerInput('dev'), policies).rule).toBe('target');
  });

  it('n\u2019ouvre ni le nombre d\u2019instances ni la configuration du worker', () => {
    for (const action of ['scale_cloud_run', 'restore_cloud_run_config'] as const) {
      expect(allowedTargets(action, allowlistOf('dev'))).not.toContain('my-api-worker');
      expect(repoPolicies().environments.dev?.runbooks[action]).not.toContain('my-api-worker');
    }
  });

  it('révision ratée qui n\u2019a jamais reçu de trafic : rien à ramener en arrière', () => {
    const revisions = [
      { name: 'my-api-worker-00043-xyz', createdAt: '2026-12-19T09:55:00Z', trafficPercent: 0, ready: false },
      { name: 'my-api-worker-00042-abc', createdAt: '2026-12-18T16:00:00Z', trafficPercent: 100, ready: true },
    ];
    expect(evaluate(workerInput('dev', { facts: { revisions, cloudSql: null } }), L3)).toMatchObject({
      outcome: 'refused',
      reason: 'revision_is_current',
    });
  });
});

describe('Moteur de règles', () => {
  it('règles du dépôt : jamais d\u2019exécution sans approbation (L2 au plus en dev, L1 ailleurs)', () => {
    const policies = repoPolicies();
    expect(policies.version).toMatch(/^[0-9a-f]{12}$/);
    expect(evaluate(input({ configLevel: 'L1' }), policies)).toMatchObject({
      outcome: 'refused',
      rule: 'autonomy_level',
    });
    // Même avec une configuration L3 : approbation requise en dev, refus en staging et en prod
    expect(evaluate(input(), policies)).toMatchObject({ outcome: 'needs_approval', effectiveLevel: 'L2' });
    for (const env of ['staging', 'prod'] as const) {
      expect(evaluate(input({ env }), policies)).toMatchObject({ outcome: 'refused', rule: 'autonomy_level', effectiveLevel: 'L1' });
    }
  });

  it('« none » et « escalate » ne demandent aucun contrôle, même interrupteur activé', () => {
    expect(evaluate(input({ proposal: proposal({ action: 'none', target: null, parameters: {} }), killSwitchEnabled: true }), L3).outcome).toBe('no_action');
    expect(evaluate(input({ proposal: proposal({ action: 'escalate', target: null, parameters: {} }), killSwitchEnabled: true }), L3).outcome).toBe('escalate');
  });

  it('1. interrupteur activé : refus', () => {
    expect(evaluate(input({ killSwitchEnabled: true }), L3)).toMatchObject({ outcome: 'refused', rule: 'kill_switch' });
  });

  it('1. disjoncteur ouvert, ou seuil d\u2019échecs atteint (et il faut l\u2019ouvrir)', () => {
    expect(evaluate(input({ breaker: { open: true, resetAt: null } }), L3).rule).toBe('circuit_breaker');
    const failures = [1, 2, 3].map((i) =>
      action({ id: `f${i}`, target: 'my-web-app', status: 'failed', createdAt: new Date(now.getTime() - i * 60_000) }),
    );
    expect(evaluate(input({ history: failures }), L3)).toMatchObject({ rule: 'circuit_breaker', tripBreaker: true });
    // Les échecs antérieurs au réarmement humain ne comptent plus
    const reset = { open: false, resetAt: new Date(now.getTime() - 30_000) };
    expect(evaluate(input({ history: failures, breaker: reset }), L3).rule).not.toBe('circuit_breaker');
  });

  it('2. niveau effectif = le plus bas (configuration, environnement, runbook)', () => {
    expect(evaluate(input({ configLevel: 'L1' }), L3).rule).toBe('autonomy_level');
    const p = structuredClone(L3);
    if (p.runbooks.rollback_cloud_run) p.runbooks.rollback_cloud_run.certified_level = 'L2';
    expect(evaluate(input(), p)).toMatchObject({ outcome: 'needs_approval', effectiveLevel: 'L2' });
  });

  it('3. runbook absent du catalogue des règles : refus', () => {
    const p = structuredClone(L3);
    delete p.runbooks.rollback_cloud_run;
    expect(evaluate(input(), p)).toMatchObject({ outcome: 'refused', rule: 'catalogue' });
  });

  it('4. cible hors permissions.yaml ou hors configuration du service : refus', () => {
    const p = structuredClone(L3);
    if (p.environments.dev) p.environments.dev.runbooks.rollback_cloud_run = ['my-web-app'];
    expect(evaluate(input(), p).rule).toBe('target');
    const allowlist = { ...DEFAULT_TARGETS, cloudRunServices: ['my-web-app'] };
    expect(evaluate(input({ allowlist }), L3).rule).toBe('target');
  });

  it('5. paramètres hors des bornes du fichier de seuils : refus', () => {
    const scale = (parameters: object) =>
      input({ proposal: proposal({ diagnosis: 'traffic_overload', action: 'scale_cloud_run', parameters }) });
    expect(evaluate(scale({ min_instances: 4 }), L3)).toMatchObject({ rule: 'parameters', reason: 'min_instances_above_limit' });
    expect(evaluate(scale({ min_instances: 3, max_instances: 2 }), L3).reason).toBe('min_above_max');
    const sql = input({
      proposal: proposal({ diagnosis: 'database_saturation', action: 'cloud_sql_scale', target: 'monapp-dev-db', parameters: { tier: 'db-perf-optimized-n-96' } }),
    });
    expect(evaluate(sql, L3).reason).toBe('tier_not_permitted');
  });

  it('6. diagnostic ou gravité non prévus pour le runbook : refus', () => {
    expect(evaluate(input({ proposal: proposal({ diagnosis: 'traffic_overload' }) }), L3).reason).toBe('diagnosis_not_covered');
    expect(evaluate(input({ proposal: proposal({ severity: 'low' }) }), L3).reason).toBe('severity_not_covered');
  });

  it('7. confiance sous le seuil du runbook : refus (et au-dessus, jamais suffisante seule)', () => {
    expect(evaluate(input({ proposal: proposal({ confidence: 0.5 }) }), L3).rule).toBe('confidence');
    expect(evaluate(input({ proposal: proposal({ confidence: 1, severity: 'low' }) }), L3).rule).toBe('case');
  });

  it('8. préconditions du retour arrière vérifiées sur les révisions lues', () => {
    const noFacts = input({ facts: { revisions: [], cloudSql: null } });
    expect(evaluate(noFacts, L3)).toMatchObject({ rule: 'precondition', reason: 'revisions_unknown' });
    // Incident ouvert bien après la mise en service : ce n'est pas une régression du déploiement
    const late = input({ incident: { id: 'inc-1', openedAt: new Date('2026-12-19T15:00:00Z') }, now: new Date('2026-12-19T15:01:00Z') });
    expect(evaluate(late, L3).reason).toBe('incident_not_after_deployment');
    // Révision visée remplacée après 10 min : pas prouvée saine
    const young = revisions.map((r) => (r.trafficPercent === 0 ? { ...r, createdAt: '2026-12-19T09:45:00Z' } : r));
    expect(evaluate(input({ facts: { revisions: young, cloudSql: null } }), L3).reason).toBe('revision_not_proven_healthy');
    const notReady = revisions.map((r) => (r.trafficPercent === 0 ? { ...r, ready: false } : r));
    expect(evaluate(input({ facts: { revisions: notReady, cloudSql: null } }), L3).reason).toBe('revision_not_ready');
  });

  it('8. palier Cloud SQL : seulement à la hausse, d\u2019au plus deux crans, instance prête', () => {
    const sql = (tier: string, state = 'RUNNABLE') =>
      input({
        proposal: proposal({ diagnosis: 'database_saturation', action: 'cloud_sql_scale', target: 'monapp-dev-db', parameters: { tier } }),
        facts: { revisions, cloudSql: { state, tier: 'db-g1-small', databaseVersion: 'POSTGRES_16' } },
      });
    expect(evaluate(sql('db-f1-micro'), L3).reason).toBe('tier_not_an_upgrade');
    expect(evaluate(sql('db-custom-1-3840', 'MAINTENANCE'), L3).reason).toBe('instance_not_runnable');
    // Toujours soumis à approbation, même en L3
    expect(evaluate(sql('db-custom-2-7680'), L3)).toMatchObject({ outcome: 'needs_approval', reason: 'runbook' });
  });

  it('8. restauration : référence présente, récente, différente de l\u2019état actuel, dans les bornes', () => {
    const baseline = {
      service: 'my-web-app',
      ingress: 'INGRESS_TRAFFIC_ALL' as const,
      minInstances: 0,
      maxInstances: 10,
      capturedAt: new Date('2026-12-19T04:00:00Z'),
      by: 'auto' as const,
    };
    const drifted = { ingress: 'INGRESS_TRAFFIC_INTERNAL_ONLY' as const, minInstances: 0, maxInstances: 10 };
    const restore = (facts: Partial<EngineInput['facts']>) =>
      input({
        proposal: proposal({ diagnosis: 'configuration_error', action: 'restore_cloud_run_config', target: 'my-web-app', parameters: {} }),
        facts: { revisions, cloudSql: null, ...facts },
      });
    expect(evaluate(restore({ baseline: null, currentSettings: drifted }), L3).reason).toBe('no_baseline');
    expect(evaluate(restore({ baseline, currentSettings: null }), L3).reason).toBe('current_config_unknown');
    expect(evaluate(restore({ baseline, currentSettings: { ...drifted, ingress: 'INGRESS_TRAFFIC_ALL' } }), L3).reason).toBe('already_at_baseline');
    expect(
      evaluate(restore({ baseline: { ...baseline, capturedAt: new Date('2026-11-01T00:00:00Z') }, currentSettings: drifted }), L3).reason,
    ).toBe('baseline_too_old');
    expect(evaluate(restore({ baseline: { ...baseline, minInstances: 8 }, currentSettings: drifted }), L3).reason).toBe(
      'baseline_min_instances_above_limit',
    );
    // Toujours soumise à approbation, même en L3
    expect(evaluate(restore({ baseline, currentSettings: drifted }), L3)).toMatchObject({ outcome: 'needs_approval', reason: 'runbook' });
    // Diagnostic non prévu (surcharge) : refus
    const overload = input({
      proposal: proposal({ diagnosis: 'traffic_overload', action: 'restore_cloud_run_config', target: 'my-web-app', parameters: {} }),
      facts: { revisions, cloudSql: null, baseline, currentSettings: drifted },
    });
    expect(evaluate(overload, L3).reason).toBe('diagnosis_not_covered');
  });

  it('9. délai de carence et limites de fréquence', () => {
    const recent = action({ target: 'my-api', runbook: 'scale_cloud_run', createdAt: new Date(now.getTime() - 10 * 60_000) });
    expect(evaluate(input({ history: [recent] }), L3).rule).toBe('cooldown');
    // Une action refusée par un humain ne compte pas
    expect(evaluate(input({ history: [{ ...recent, status: 'rejected' }] }), L3).rule).not.toBe('cooldown');
    const day = [1, 2, 3, 4, 5, 6].map((i) =>
      action({ id: `d${i}`, target: 'my-web-app', createdAt: new Date(now.getTime() - i * 2 * 3_600_000) }),
    );
    expect(evaluate(input({ history: day }), L3)).toMatchObject({ rule: 'rate_limit', reason: 'daily_limit' });
  });

  it('10. action déjà en cours pour l\u2019incident ou la cible : refus', () => {
    const running = action({
      incidentId: 'inc-1',
      target: 'my-web-app',
      status: 'running',
      createdAt: new Date(now.getTime() - 3 * 3_600_000),
      lockedUntil: new Date(now.getTime() + 60_000),
    });
    expect(evaluate(input({ history: [running] }), L3).rule).toBe('in_progress');
    // Verrou expiré : ne bloque plus
    expect(evaluate(input({ history: [{ ...running, lockedUntil: new Date(now.getTime() - 1) }] }), L3).rule).not.toBe('in_progress');
  });

  it('11. approbation : cible my-api (migrations), niveau L2, deux retours arrière de suite', () => {
    expect(evaluate(input(), L3)).toMatchObject({ outcome: 'needs_approval', reason: 'target' });
    expect(evaluate(input(), policiesAt('L2'))).toMatchObject({ outcome: 'needs_approval', reason: 'target,level_L2' });

    const webRevisions = revisions.map((r) => ({ ...r, name: r.name.replace('my-api', 'my-web-app') }));
    const base = proposal();
    if (base.action !== 'rollback_cloud_run') throw new Error('proposition de test inattendue');
    const webProposal: ModelProposal = { ...base, target: 'my-web-app', parameters: { revision: 'my-web-app-00042-abc' } };
    const web = (history: ActionRecord[] = []) =>
      input({
        proposal: webProposal,
        facts: { revisions: webRevisions, cloudSql: null },
        history,
      });
    expect(evaluate(web(), L3)).toMatchObject({ outcome: 'allowed', rule: null, effectiveLevel: 'L3' });
    const previous = action({ target: 'my-web-app', createdAt: new Date(now.getTime() - 5 * 3_600_000) });
    expect(evaluate(web([previous]), L3)).toMatchObject({ outcome: 'needs_approval', reason: 'consecutive_rollback' });
    expect(evaluate(web([{ ...previous, humanConfirmed: true }]), L3).outcome).toBe('allowed');
  });

  it('simulation : ignore l\u2019interrupteur, le disjoncteur et le niveau, garde les autres règles', () => {
    const blocked = input({ killSwitchEnabled: true, breaker: { open: true, resetAt: null }, configLevel: 'L1' });
    expect(evaluate(blocked, repoPolicies(), { simulate: true })).toMatchObject({ outcome: 'needs_approval', effectiveLevel: 'L3' });
    expect(evaluate({ ...blocked, proposal: proposal({ confidence: 0.2 }) }, repoPolicies(), { simulate: true }).rule).toBe('confidence');
  });
});

describe('Runbooks du 2026-12-24 : redémarrage, baisse des instances, relance d\u2019un job (dev seulement)', () => {
  const allowlistOf = (env: string): TargetAllowlist => ({
    ...DEFAULT_TARGETS,
    restartableCloudRunServices: restartableServices(env),
    runnableCloudRunJobs: runnableJobs(env),
  });
  const propose = (overrides: object): ModelProposal => {
    const result = validateProposal(proposalText({ requires_approval: false, ...overrides }), allowlistOf('dev'), []);
    if (!result.valid) throw new Error(`proposition de test invalide : ${result.reason}`);
    return result.proposal;
  };
  const restart = propose({ diagnosis: 'worker_stopped', action: 'restart_cloud_run', target: 'my-api-worker', parameters: {} });
  const limit = (max: number) =>
    propose({ diagnosis: 'database_saturation', action: 'limit_cloud_run_instances', target: 'my-api', parameters: { max_instances: max } });
  const runJob = propose({ diagnosis: 'scheduled_job_failed', severity: 'medium', action: 'run_cloud_run_job', target: 'file-scanner-signatures', parameters: {} });

  const settings = { ingress: 'INGRESS_TRAFFIC_ALL' as const, minInstances: 1, maxInstances: 3 };
  const worker = [
    { name: 'my-api-worker-00043-xyz', createdAt: '2026-12-19T08:00:00Z', trafficPercent: 100, ready: true },
    { name: 'my-api-worker-00042-abc', createdAt: '2026-12-18T16:00:00Z', trafficPercent: 0, ready: true },
  ];
  const job = (status: 'succeeded' | 'failed' | 'running' | 'cancelled' | 'unknown') => ({
    latestExecution: { createdAt: '2026-12-19T09:50:00Z', completedAt: null, status },
    recentExecutions: [],
  });
  const facts = { revisions: worker, cloudSql: null, currentSettings: settings, job: job('failed') };
  const run = (p: ModelProposal, f: Partial<EngineInput['facts']> = {}, env: 'dev' | 'staging' | 'prod' = 'dev', policies = L3) =>
    evaluate(input({ proposal: p, env, allowlist: allowlistOf(env), facts: { ...facts, ...f } }), policies);

  it('approbation toujours exigée, même au niveau L3', () => {
    for (const p of [restart, limit(2), runJob]) {
      expect(run(p)).toMatchObject({ outcome: 'needs_approval', reason: 'runbook' });
      expect(run(p, {}, 'dev', repoPolicies())).toMatchObject({ outcome: 'needs_approval', effectiveLevel: 'L2' });
    }
  });

  it('refusés en staging et en prod, même si leur niveau montait', () => {
    const policies = policiesAt('L3');
    for (const env of ['staging', 'prod'] as const) {
      const environment = policies.environments[env];
      if (environment) environment.autonomy_level = 'L3';
      for (const p of [restart, limit(2), runJob]) expect(run(p, {}, env, policies)).toMatchObject({ outcome: 'refused', rule: 'target' });
    }
  });

  it('redémarrage : inutile si la révision ne démarre pas, si le trafic est ailleurs ou si le minimum est à 0', () => {
    const [current, previous] = worker;
    if (!current || !previous) throw new Error('données de test');
    expect(run(restart, { revisions: [] }).reason).toBe('revisions_unknown');
    expect(run(restart, { revisions: [{ ...current, ready: false }, previous] }).reason).toBe('latest_revision_not_ready');
    expect(run(restart, { revisions: [{ ...current, trafficPercent: 0 }, { ...previous, trafficPercent: 100 }] }).reason).toBe(
      'traffic_not_on_latest_revision',
    );
    expect(run(restart, { currentSettings: { ...settings, minInstances: 0 } }).reason).toBe('min_instances_zero');
    expect(run(restart, { currentSettings: null }).reason).toBe('current_config_unknown');
  });

  it('baisse des instances : seulement à la baisse, jamais sous 2 ni sous le minimum', () => {
    expect(run(limit(1)).reason).toBe('max_instances_below_limit');
    expect(run(limit(3)).reason).toBe('not_a_reduction');
    expect(run(limit(2), { currentSettings: { ...settings, minInstances: 3, maxInstances: 5 } }).reason).toBe('below_min_instances');
    expect(run(limit(2), { currentSettings: null }).reason).toBe('current_config_unknown');
  });

  it('relance d\u2019un job : jamais pendant une exécution, ni sans connaître son état ; jamais la migration', () => {
    expect(run(runJob, { job: job('running') }).reason).toBe('job_already_running');
    expect(run(runJob, { job: job('unknown') }).reason).toBe('job_already_running');
    expect(run(runJob, { job: null }).reason).toBe('job_state_unknown');
    for (const env of ['dev', 'staging', 'prod']) expect(allowedTargets('run_cloud_run_job', allowlistOf(env))).not.toContain('my-api-migrate');
  });
});
