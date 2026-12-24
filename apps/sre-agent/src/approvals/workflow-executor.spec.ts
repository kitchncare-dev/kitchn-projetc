import { readFileSync } from 'node:fs';

import type { GcpHttp } from '../gcp/http.js';
import type { ActionRecord } from '../policy/engine.js';
import type { RunbookId } from '../llm/catalogue.js';
import { repoPolicies } from '../testing/fakes.js';
import { WorkflowExecutor, WORKFLOWS } from './workflow-executor.js';

const action: ActionRecord = {
  id: 'inc-1-scale_cloud_run',
  incidentId: 'inc-1',
  runbook: 'scale_cloud_run',
  target: 'my-api',
  status: 'running',
  createdAt: new Date(),
  lockedUntil: new Date(),
  humanConfirmed: true,
  parameters: { min_instances: 2 },
};

function http(states: object[]): GcpHttp & { posted: { url: string; body: unknown }[] } {
  const posted: { url: string; body: unknown }[] = [];
  let i = 0;
  return {
    posted,
    post: (url, body) => {
      posted.push({ url, body });
      return Promise.resolve({ name: 'projects/p/locations/r/workflows/w/executions/e1', state: 'ACTIVE' });
    },
    get: () => Promise.resolve(states[Math.min(i++, states.length - 1)]),
  };
}

describe('WorkflowExecutor', () => {
  it('lance le workflow du runbook avec la cible et les paramètres, puis attend la fin', async () => {
    const fake = http([{ state: 'ACTIVE' }, { state: 'SUCCEEDED', result: '"ok"' }]);
    const executor = new WorkflowExecutor(fake, 'aiops', 'europe-west1', () => Promise.resolve());
    expect(await executor.execute(action, 10_000)).toEqual({ state: 'succeeded', detail: '"ok"' });
    expect(fake.posted[0]?.url).toBe(
      'https://workflowexecutions.googleapis.com/v1/projects/aiops/locations/europe-west1/workflows/sre-cloud-run-scale/executions',
    );
    const body = fake.posted[0]?.body as { argument?: string } | undefined;
    expect(JSON.parse(body?.argument ?? '{}')).toEqual({
      action_id: 'inc-1-scale_cloud_run',
      incident_id: 'inc-1',
      target: 'my-api',
      parameters: { min_instances: 2 },
    });
  });

  it('échec du workflow, et runbook sans workflow (catalogue fermé)', async () => {
    const executor = new WorkflowExecutor(http([{ state: 'FAILED', error: { payload: 'cible refusée' } }]), 'p', 'r', () => Promise.resolve());
    expect(await executor.execute(action, 10_000)).toEqual({ state: 'failed', detail: 'FAILED cible refusée' });
    expect(executor.canExecute('cloud_sql_diagnostic')).toBe(false);
    expect((await executor.execute({ ...action, runbook: 'cloud_sql_diagnostic' }, 10_000)).state).toBe('failed');
  });

  it('chaque runbook « change » du dépôt a son workflow, déclaré dans Terraform', () => {
    const terraform = readFileSync(new URL('../../../../infra/modules/sre-agent/execution.tf', import.meta.url), 'utf8');
    for (const [id, runbook] of Object.entries(repoPolicies().runbooks)) {
      const workflow = WORKFLOWS[id as RunbookId];
      expect([id, workflow !== undefined]).toEqual([id, runbook.kind === 'change']);
      if (workflow) expect(terraform).toContain(`${workflow} `);
    }
  });

  it('toujours en cours au délai : « running »', async () => {
    let t = 0;
    const executor = new WorkflowExecutor(http([{ state: 'ACTIVE' }]), 'p', 'r', () => Promise.resolve(), () => (t += 4_000));
    expect((await executor.execute(action, 10_000)).state).toBe('running');
  });

  it('enregistre le nom de l’exécution dès son lancement, et relit son état au balayage', async () => {
    const fake = http([{ state: 'SUCCEEDED', result: '"ok"', endTime: '2026-12-22T10:00:00Z' }]);
    const executor = new WorkflowExecutor(fake, 'aiops', 'europe-west1', () => Promise.resolve());
    const names: string[] = [];
    await executor.execute(action, 10_000, (name) => {
      names.push(name);
      return Promise.resolve();
    });
    expect(names).toEqual(['projects/p/locations/r/workflows/w/executions/e1']);
    const signal = AbortSignal.timeout(1_000);
    expect(await executor.status('projects/aiops/locations/europe-west1/workflows/sre-cloud-run-scale/executions/e1', signal)).toEqual({
      state: 'succeeded',
      detail: '"ok"',
      endedAt: new Date('2026-12-22T10:00:00Z'),
    });
    // Nom relu dans le registre : jamais une URL libre ni un autre workflow que sre-*
    expect((await executor.status('https://exemple.test/x', signal)).detail).toBe('execution_name_invalid');
    expect((await executor.status('projects/p/locations/r/workflows/autre/executions/e1', signal)).state).toBe('failed');
  });

  it('workflow lancé puis erreur (enregistrement du nom, lecture) : « en cours », jamais « échec »', async () => {
    const fake = http([{ state: 'SUCCEEDED' }]);
    const executor = new WorkflowExecutor(fake, 'aiops', 'europe-west1', () => Promise.resolve());
    const failingSave = () => Promise.reject(new Error('Firestore indisponible'));
    expect((await executor.execute(action, 10_000, failingSave)).state).toBe('running');
    const unreadable = { ...fake, get: () => Promise.reject(new Error('503')) };
    const second = new WorkflowExecutor(unreadable, 'aiops', 'europe-west1', () => Promise.resolve());
    expect((await second.execute(action, 10_000)).state).toBe('running');
  });
});
