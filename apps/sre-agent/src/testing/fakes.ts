import { fileURLToPath } from 'node:url';

import type { Collectors } from '../diagnostics/collectors.js';
import { DEFAULT_TARGETS } from '../llm/catalogue.js';
import type { Logger } from '../observability/logger.js';
import { Decider, type DecisionRepository } from '../policy/decider.js';
import { loadPolicies, type PolicySet } from '../policy/policy.js';
import type { DiagnosisModel, ModelResponse } from '../llm/vertex-gemini.js';

export const proposalText = (o: object = {}) =>
  JSON.stringify({
    diagnosis: 'deployment_regression',
    severity: 'critical',
    confidence: 0.92,
    action: 'rollback_cloud_run',
    target: 'my-api',
    parameters: { revision: 'my-api-00042-abc' },
    requires_approval: false,
    reasoning_summary: 'Hausse des 5xx juste après la révision 00043.',
    ...o,
  });

export const okResponse = (text = proposalText()): ModelResponse => ({
  ok: true,
  text,
  usage: { promptTokens: 900, outputTokens: 100, totalTokens: 1000 },
  modelVersion: 'test',
});

export class FakeModel implements DiagnosisModel {
  readonly name = 'fake';
  readonly contexts: unknown[] = [];
  constructor(private readonly responses: (ModelResponse | Error)[]) {}

  generate(context: unknown): Promise<ModelResponse> {
    this.contexts.push(context);
    const next = this.responses.shift() ?? new Error('plus de réponse');
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  }
}

export const fakeCollectors = (overrides: Partial<Collectors> = {}): Collectors => ({
  revisions: () =>
    Promise.resolve([
      { name: 'my-api-00043-xyz', createdAt: '2026-12-19T09:55:00Z', trafficPercent: 100, ready: true },
      { name: 'my-api-00042-abc', createdAt: '2026-12-18T16:00:00Z', trafficPercent: 0, ready: true },
    ]),
  requestCounts: () =>
    Promise.resolve([{ responseClass: '5xx', points: [{ end: '2026-12-19T10:00:00Z', count: 87 }] }]),
  logs: () =>
    Promise.resolve({
      requests: [{ method: 'GET', route: '/v1/requests/:id', statusClass: '5xx', count: 87 }],
      system: [{ at: '2026-12-19T09:56:00Z', text: 'Container called exit(1).' }],
    }),
  cloudSql: () => Promise.resolve({ state: 'RUNNABLE', tier: 'db-f1-micro', databaseVersion: 'POSTGRES_16' }),
  ...overrides,
});

/** Règles réelles du dépôt (policies/*.yaml). */
export function repoPolicies(): PolicySet {
  return loadPolicies(fileURLToPath(new URL('../../policies/', import.meta.url)));
}

/** Décideur sur les règles réelles, niveau L1 (comme en service). */
export function testDecider(repository: DecisionRepository, logger: Logger, now: () => Date, policies = repoPolicies()) {
  return new Decider(policies, repository, logger, { env: 'dev', configLevel: 'L1', allowlist: DEFAULT_TARGETS }, now);
}
