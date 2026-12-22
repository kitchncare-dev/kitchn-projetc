import { InMemoryIncidentRepository } from '../incidents/repository.js';
import { DEFAULT_TARGETS } from '../llm/catalogue.js';
import { validateProposal } from '../llm/schemas.js';
import { MemoryLogger } from '../observability/logger.js';
import { Decider } from '../policy/decider.js';
import type { ActionRecord } from '../policy/engine.js';
import { proposalText, repoPolicies } from '../testing/fakes.js';
import { ApprovalService, type ApprovalDeps } from './approval-service.js';
import { WORKFLOWS, type ExecutionResult, type Executor } from './workflow-executor.js';

const decidedAt = new Date('2026-12-19T10:06:00Z');
const revisions = [
  { name: 'my-web-app-00043-xyz', createdAt: '2026-12-19T09:55:00Z', trafficPercent: 100, ready: true },
  { name: 'my-web-app-00042-abc', createdAt: '2026-12-18T16:00:00Z', trafficPercent: 0, ready: true },
];

class FakeExecutor implements Executor {
  readonly executed: ActionRecord[] = [];
  constructor(private readonly result: ExecutionResult = { state: 'succeeded', detail: 'trafic : my-web-app-00042-abc 100 %' }) {}
  canExecute(runbook: ActionRecord['runbook']): boolean {
    return WORKFLOWS[runbook] !== undefined;
  }
  async execute(action: ActionRecord, _deadlineMs: number, onStarted?: (name: string) => Promise<void>): Promise<ExecutionResult> {
    this.executed.push(action);
    await onStarted?.('projects/aiops/locations/europe-west1/workflows/sre-cloud-run-rollback/executions/e1');
    return this.result;
  }
  status(): Promise<ExecutionResult> {
    return Promise.resolve(this.result);
  }
}

/** Décision réelle en L2 sur les règles du dépôt (dev), puis service d'approbation. */
async function setup(overrides: Partial<ApprovalDeps> = {}, clickAt = new Date('2026-12-19T10:10:00Z')) {
  const repository = new InMemoryIncidentRepository();
  repository.killSwitch = { enabled: false, reason: null };
  const logger = new MemoryLogger();
  const policies = repoPolicies();
  const decider = new Decider(policies, repository, logger, { env: 'dev', configLevel: 'L2', allowlist: DEFAULT_TARGETS }, () => decidedAt);
  const text = proposalText({ target: 'my-web-app', parameters: { revision: 'my-web-app-00042-abc' } });
  const result = validateProposal(text, DEFAULT_TARGETS, revisions.map((r) => r.name));
  if (!result.valid) throw new Error(result.reason);
  const decision = await decider.decide({ id: 'inc-1', openedAt: new Date('2026-12-19T10:05:00Z') }, result.proposal, {
    revisions,
    cloudSql: null,
  });
  const executor = new FakeExecutor();
  const service = new ApprovalService({
    repository,
    executor,
    logger,
    policyVersion: policies.version,
    configLevel: 'L2',
    actionLockMinutes: 30,
    executionDeadlineMs: 1_000,
    verification: policies.thresholds.verification,
    now: () => clickAt,
    ...overrides,
  });
  const token = decision.approval?.token ?? '';
  const action = () => repository.actions.get('inc-1-rollback_cloud_run');
  return { repository, logger, decision, executor, service, token, action };
}

describe('Approbation sur Telegram (L2)', () => {
  it('la décision L2 réserve l\u2019action avec un jeton court, ses paramètres et la version des règles', async () => {
    const { decision, action, token } = await setup();
    expect(decision).toMatchObject({ outcome: 'needs_approval', actionId: 'inc-1-rollback_cloud_run' });
    expect(decision.approval?.expiresAt.toISOString()).toBe('2026-12-19T10:21:00.000Z');
    // Bouton Telegram : « sre:ok:<jeton> » doit tenir dans 64 octets
    expect(`sre:ok:${token}`.length).toBeLessThanOrEqual(64);
    expect(action()).toMatchObject({
      status: 'pending_approval',
      approvalToken: token,
      parameters: { revision: 'my-web-app-00042-abc' },
      policyVersion: repoPolicies().version,
    });
  });

  it('approuvée : exécutée une seule fois, puis « déjà traitée »', async () => {
    const { service, token, executor, action, logger } = await setup();
    const first = await service.answer(token, true);
    expect(first.status).toBe('executed');
    expect(first.message).toContain('rollback_cloud_run sur my-web-app');
    expect(first.message).toContain('Vérification en cours');
    // Workflow réussi : rien n'est prouvé, la vérification décidera ; la cible reste verrouillée jusqu'à l'échéance
    expect(action()).toMatchObject({
      status: 'verifying',
      humanConfirmed: true,
      executionName: 'projects/aiops/locations/europe-west1/workflows/sre-cloud-run-rollback/executions/e1',
      finishedAt: new Date('2026-12-19T10:10:00Z'),
      lockedUntil: new Date('2026-12-19T11:10:00Z'),
    });
    expect(executor.executed).toHaveLength(1);

    expect((await service.answer(token, true)).status).toBe('already_handled');
    expect(executor.executed).toHaveLength(1);
    expect(logger.events()).toContain('action_executed');
  });

  it('refusée : rien n\u2019est exécuté, la cible est libérée', async () => {
    const { service, token, executor, action } = await setup();
    expect((await service.answer(token, false)).status).toBe('rejected');
    expect(action()?.status).toBe('rejected');
    expect(action()?.lockedUntil.toISOString()).toBe('2026-12-19T10:10:00.000Z');
    expect(executor.executed).toHaveLength(0);
  });

  it('interrupteur activé ou disjoncteur ouvert : bloquée, reste en attente (nouveau clic possible)', async () => {
    const ctx = await setup();
    ctx.repository.killSwitch = { enabled: true, reason: null };
    expect((await ctx.service.answer(ctx.token, true)).status).toBe('blocked');
    ctx.repository.killSwitch = null; // illisible = activé
    expect((await ctx.service.answer(ctx.token, true)).status).toBe('blocked');
    ctx.repository.killSwitch = { enabled: false, reason: null };
    ctx.repository.breaker = { open: true, resetAt: null };
    expect((await ctx.service.answer(ctx.token, true)).status).toBe('blocked');
    expect(ctx.action()?.status).toBe('pending_approval');
    expect(ctx.executor.executed).toHaveLength(0);

    ctx.repository.breaker = { open: false, resetAt: null };
    expect((await ctx.service.answer(ctx.token, true)).status).toBe('executed');
  });

  it('expirée, règles changées ou configuration L1 : jamais exécutée', async () => {
    const late = await setup({}, new Date('2026-12-19T10:22:00Z'));
    expect((await late.service.answer(late.token, true)).status).toBe('expired');
    expect(late.action()?.status).toBe('expired');

    const changed = await setup({ policyVersion: 'autre-version' });
    expect((await changed.service.answer(changed.token, true)).status).toBe('expired');

    const l1 = await setup({ configLevel: 'L1' });
    expect((await l1.service.answer(l1.token, true)).status).toBe('blocked');

    for (const ctx of [late, changed, l1]) expect(ctx.executor.executed).toHaveLength(0);
  });

  it('jeton inconnu : rien', async () => {
    const { service, executor } = await setup();
    expect((await service.answer('inconnu-123', true)).status).toBe('unknown');
    expect(executor.executed).toHaveLength(0);
  });

  it('échec du workflow : action en échec (compte pour le disjoncteur)', async () => {
    const ctx = await setup({ executor: new FakeExecutor({ state: 'failed', detail: 'FAILED cible refusée' }) });
    const reply = await ctx.service.answer(ctx.token, true);
    expect(reply.status).toBe('failed');
    expect(ctx.action()?.status).toBe('failed');
  });

  it('mode maintenance actif ou illisible : bloquée, reste en attente', async () => {
    const ctx = await setup();
    ctx.repository.maintenance = true;
    expect((await ctx.service.answer(ctx.token, true)).status).toBe('blocked');
    ctx.repository.maintenance = null;
    expect((await ctx.service.answer(ctx.token, true)).status).toBe('blocked');
    expect(ctx.executor.executed).toHaveLength(0);
    ctx.repository.maintenance = false;
    expect((await ctx.service.answer(ctx.token, true)).status).toBe('executed');
  });

  it('commandes : maintenance et capture de la référence', async () => {
    const { service, repository } = await setup();
    expect(await service.control('maintenance_on')).toMatchObject({ maintenance: true });
    expect(repository.maintenance).toBe(true);
    expect(await service.control('maintenance_status')).toMatchObject({ maintenance: true });
    await service.control('maintenance_off');
    expect(repository.maintenance).toBe(false);
    // Sans service de capture configuré : refus explicite
    expect((await service.control('baseline_capture')).message).toContain('non configurée');
  });

  it('commandes : interrupteur et disjoncteur', async () => {
    const { service, repository } = await setup();
    await service.control('kill_switch_on');
    expect(repository.killSwitch?.enabled).toBe(true);
    await service.control('kill_switch_off');
    expect(repository.killSwitch?.enabled).toBe(false);
    repository.breaker = { open: true, resetAt: null };
    await service.control('breaker_reset');
    expect(repository.breaker).toEqual({ open: false, resetAt: new Date('2026-12-19T10:10:00Z') });
  });
});
