import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { InMemoryIncidentRepository } from '../incidents/repository.js';
import { DEFAULT_TARGETS } from '../llm/catalogue.js';
import { validateProposal, type ModelProposal } from '../llm/schemas.js';
import { MemoryLogger } from '../observability/logger.js';
import { proposalText, repoPolicies } from '../testing/fakes.js';
import { Decider } from './decider.js';
import { parsePolicies, type AutonomyLevel, type PolicySet } from './policy.js';

const now = () => new Date('2026-12-19T10:06:00Z');
const incident = { id: 'inc-1', openedAt: new Date('2026-12-19T10:05:00Z') };
const revisions = [
  { name: 'my-web-app-00043-xyz', createdAt: '2026-12-19T09:55:00Z', trafficPercent: 100, ready: true },
  { name: 'my-web-app-00042-abc', createdAt: '2026-12-18T16:00:00Z', trafficPercent: 0, ready: true },
];
const facts = { revisions, cloudSql: null };

function proposal(overrides: object = {}): ModelProposal {
  const text = proposalText({ target: 'my-web-app', parameters: { revision: 'my-web-app-00042-abc' }, ...overrides });
  const result = validateProposal(text, DEFAULT_TARGETS, revisions.map((r) => r.name));
  if (!result.valid) throw new Error(result.reason);
  return result.proposal;
}

function setup(level: AutonomyLevel, policies: PolicySet = repoPolicies()) {
  const p = structuredClone(policies);
  const dev = p.environments.dev;
  if (dev) dev.autonomy_level = level;
  for (const r of Object.values(p.runbooks)) r.certified_level = level;
  const repository = new InMemoryIncidentRepository();
  repository.killSwitch = { enabled: false, reason: null };
  const logger = new MemoryLogger();
  const decider = new Decider(p, repository, logger, { env: 'dev', configLevel: level, allowlist: DEFAULT_TARGETS }, now);
  return { repository, logger, decider };
}

describe('Decider', () => {
  it('L1 (règles du dépôt) : refus, sans réservation, avec ce que les règles auraient décidé', async () => {
    const repository = new InMemoryIncidentRepository();
    const decider = new Decider(
      repoPolicies(),
      repository,
      new MemoryLogger(),
      { env: 'dev', configLevel: 'L1', allowlist: DEFAULT_TARGETS },
      now,
    );
    const decision = await decider.decide(incident, proposal(), facts);
    expect(decision).toMatchObject({
      outcome: 'refused',
      rule: 'kill_switch',
      simulated: { outcome: 'allowed', rule: null },
      actionId: null,
      policyVersion: repoPolicies().version,
    });
    expect(repository.actions.size).toBe(0);
  });

  it('L3 : réserve l\u2019action et verrouille la cible ; un second incident sur la même cible est refusé', async () => {
    const { decider, repository } = setup('L3');
    const first = await decider.decide(incident, proposal(), facts);
    expect(first).toMatchObject({ outcome: 'allowed', actionId: 'inc-1-rollback_cloud_run' });
    expect(repository.actions.get('inc-1-rollback_cloud_run')).toMatchObject({ status: 'reserved', target: 'my-web-app' });

    const second = await decider.decide({ ...incident, id: 'inc-2' }, proposal(), facts);
    expect(second).toMatchObject({ outcome: 'refused', rule: 'cooldown', actionId: null });
  });

  it('L2 : réserve une action en attente d\u2019approbation, qui expire', async () => {
    const { decider, repository } = setup('L2');
    const decision = await decider.decide(incident, proposal(), facts);
    expect(decision).toMatchObject({ outcome: 'needs_approval', reason: 'level_L2' });
    const action = repository.actions.get('inc-1-rollback_cloud_run');
    expect(action?.status).toBe('pending_approval');
    expect(action?.lockedUntil.toISOString()).toBe('2026-12-19T10:21:00.000Z');
  });

  it('message rejoué : la réservation existe déjà, refus (pas de seconde remédiation)', async () => {
    const { decider, repository } = setup('L3');
    await decider.decide(incident, proposal(), facts);
    // Le moteur voit l'action en cours sur la même cible
    const replay = await decider.decide(incident, proposal(), facts);
    expect(replay.outcome).toBe('refused');
    expect(repository.actions.size).toBe(1);
  });

  it('conflit à la réservation (deux instances en même temps) : refus', async () => {
    const { decider, repository } = setup('L3');
    repository.reserveAction = () => Promise.resolve(false);
    expect(await decider.decide(incident, proposal(), facts)).toMatchObject({
      outcome: 'refused',
      rule: 'in_progress',
      reason: 'reservation_conflict',
    });
  });

  it('ouvre le disjoncteur quand le seuil d\u2019échecs est atteint', async () => {
    const { decider, repository, logger } = setup('L3');
    for (const i of [1, 2, 3]) {
      repository.actions.set(`f${i}`, {
        id: `f${i}`,
        incidentId: `old-${i}`,
        runbook: 'scale_cloud_run',
        target: 'my-api',
        status: 'verification_failed',
        createdAt: new Date(now().getTime() - i * 3_600_000),
        lockedUntil: new Date(0),
        humanConfirmed: false,
      });
    }
    expect((await decider.decide(incident, proposal(), facts)).rule).toBe('circuit_breaker');
    expect(repository.breaker?.open).toBe(true);
    expect(logger.entries.some((e) => e.event === 'circuit_breaker_opened')).toBe(true);
  });

  it('erreur interne (registre illisible) : refus, jamais d\u2019action par défaut', async () => {
    const { decider, repository } = setup('L3');
    repository.recentActions = () => Promise.reject(new Error('Firestore indisponible'));
    expect(await decider.decide(incident, proposal(), facts)).toMatchObject({ outcome: 'refused', rule: 'engine_error' });
  });

  it('disjoncteur ou interrupteur absents du registre : considérés comme ouvert et activé', async () => {
    const { decider, repository } = setup('L3');
    repository.breaker = null;
    expect((await decider.decide(incident, proposal(), facts)).rule).toBe('circuit_breaker');
    repository.killSwitch = null;
    expect((await decider.decide(incident, proposal(), facts)).rule).toBe('kill_switch');
  });
});

describe('Règles versionnées', () => {
  const dir = fileURLToPath(new URL('../../policies/', import.meta.url));
  const sources = {
    actions: readFileSync(`${dir}actions.yaml`, 'utf8'),
    permissions: readFileSync(`${dir}permissions.yaml`, 'utf8'),
    thresholds: readFileSync(`${dir}thresholds.yaml`, 'utf8'),
    components: readFileSync(`${dir}components.yaml`, 'utf8'),
  };

  it('les fichiers du dépôt sont valides, L2 au plus et en dev seulement, jamais L3', () => {
    const policies = parsePolicies(sources);
    // Validé par le propriétaire le 2026-12-20 : dev en L2 (approbation sur Telegram) ; staging et prod en L1
    expect(policies.environments).toMatchObject({
      dev: { autonomy_level: 'L2' },
      staging: { autonomy_level: 'L1' },
      prod: { autonomy_level: 'L1' },
    });
    const certified = Object.entries(policies.runbooks)
      .filter(([, r]) => r.certified_level !== 'L1')
      .map(([id, r]) => `${id}:${r.certified_level}`);
    expect(certified.sort()).toEqual([
      'cloud_sql_scale:L2',
      'limit_cloud_run_instances:L2',
      'restart_cloud_run:L2',
      'restore_cloud_run_config:L2',
      'rollback_cloud_run:L2',
      'run_cloud_run_job:L2',
      'scale_cloud_run:L2',
    ]);
    // Demandés par le propriétaire le 2026-12-24 : toujours approuvés, et cibles en dev seulement
    for (const id of ['cloud_sql_scale', 'restart_cloud_run', 'limit_cloud_run_instances', 'run_cloud_run_job'] as const) {
      expect([id, policies.runbooks[id]?.requires_approval]).toEqual([id, true]);
    }
    for (const env of ['staging', 'prod'] as const) {
      expect(Object.keys(policies.environments[env]?.runbooks ?? {})).not.toContain('restart_cloud_run');
    }
    // La restauration change l'exposition publique : toujours approuvée par un humain
    expect(policies.runbooks.restore_cloud_run_config?.requires_approval).toBe(true);
    expect(parsePolicies({ ...sources, thresholds: `${sources.thresholds}\n# commentaire` }).version).not.toBe(policies.version);
  });

  it('refuse un fichier invalide : champ inconnu, runbook hors catalogue, niveau inconnu', () => {
    expect(() => parsePolicies({ ...sources, thresholds: `${sources.thresholds}\nunknown: 1\n` })).toThrow();
    expect(() =>
      parsePolicies({ ...sources, permissions: sources.permissions.replace('rollback_cloud_run:', 'feature_flag_disable:') }),
    ).toThrow();
    expect(() => parsePolicies({ ...sources, permissions: sources.permissions.replace('autonomy_level: L2', 'autonomy_level: L4') })).toThrow();
    expect(() => parsePolicies({ ...sources, actions: 'runbooks: [' })).toThrow();
  });
});
