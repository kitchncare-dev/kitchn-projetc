import type { GcpHttp } from '../gcp/http.js';
import type { ActionRecord } from '../policy/engine.js';
import { WorkflowExecutor } from './workflow-executor.js';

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
    expect(executor.canExecute('cloud_sql_scale')).toBe(false);
    expect((await executor.execute({ ...action, runbook: 'cloud_sql_scale' }, 10_000)).state).toBe('failed');
  });

  it('toujours en cours au délai : « running »', async () => {
    let t = 0;
    const executor = new WorkflowExecutor(http([{ state: 'ACTIVE' }]), 'p', 'r', () => Promise.resolve(), () => (t += 4_000));
    expect((await executor.execute(action, 10_000)).state).toBe('running');
  });
});
