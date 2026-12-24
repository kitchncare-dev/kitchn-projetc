import { fileURLToPath } from 'node:url';

import type { CloudRunConfig, CloudSqlDetails, Collectors } from '../diagnostics/collectors.js';
import type { DiagnoserOptions } from '../diagnostics/diagnoser.js';
import { DEFAULT_TARGETS } from '../llm/catalogue.js';
import type { Logger } from '../observability/logger.js';
import { Decider, type DecisionRepository } from '../policy/decider.js';
import { loadPolicies, type PolicySet } from '../policy/policy.js';
import type { DiagnosisModel, ModelResponse, ToolSession } from '../llm/vertex-gemini.js';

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

/** Étape scriptée : appels d'outils que le faux modèle fait avant de répondre. */
export interface FakeToolStep {
  toolCalls: { name: string; args: unknown }[];
}

export class FakeModel implements DiagnosisModel {
  readonly name = 'fake';
  readonly contexts: unknown[] = [];
  readonly toolResults: object[] = [];
  readonly toolsOffered: boolean[] = [];
  constructor(private readonly responses: (ModelResponse | Error | FakeToolStep)[]) {}

  async generate(context: unknown, signal: AbortSignal, tools?: ToolSession): Promise<ModelResponse> {
    this.contexts.push(context);
    this.toolsOffered.push(tools !== undefined);
    for (;;) {
      const next = this.responses.shift() ?? new Error('plus de réponse');
      if (next instanceof Error) throw next;
      if (!('toolCalls' in next)) return next;
      for (const call of next.toolCalls) {
        if (!tools) throw new Error('outils non proposés');
        this.toolResults.push(await tools.execute(call.name, call.args, signal));
      }
    }
  }
}

export const fakeCloudRunConfig = (overrides: Partial<CloudRunConfig> = {}): CloudRunConfig => ({
  ingress: 'INGRESS_TRAFFIC_ALL',
  latestReadyRevision: 'my-api-00043-xyz',
  latestCreatedRevision: 'my-api-00043-xyz',
  conditions: [{ type: 'Ready', state: 'CONDITION_SUCCEEDED', reason: null, message: null }],
  serviceAccount: 'sa-api-runtime',
  minInstances: 0,
  maxInstances: 3,
  concurrency: 80,
  timeout: '300s',
  vpcEgress: 'PRIVATE_RANGES_ONLY',
  cloudSqlConnections: 0,
  containers: [
    {
      image: 'my-api@sha256:0123456789ab',
      cpu: '1',
      memory: '512Mi',
      cpuIdle: true,
      port: 8080,
      envNames: ['NODE_ENV'],
      secretEnvNames: ['REDIS_AUTH'],
      startupProbe: 'http /health, période 10s',
      livenessProbe: null,
    },
  ],
  ...overrides,
});

export const fakeCloudSql = (overrides: Partial<CloudSqlDetails> = {}): CloudSqlDetails => ({
  state: 'RUNNABLE',
  tier: 'db-f1-micro',
  databaseVersion: 'POSTGRES_16',
  availabilityType: 'ZONAL',
  activationPolicy: 'ALWAYS',
  diskSizeGb: '10',
  diskType: 'PD_SSD',
  diskAutoResize: true,
  publicIpEnabled: false,
  backupEnabled: true,
  maintenanceWindow: null,
  scheduledMaintenance: null,
  databaseFlags: [],
  recentOperations: [],
  ...overrides,
});

export const fakeCollectors = (overrides: Partial<Collectors> = {}): Collectors => ({
  revisions: () =>
    Promise.resolve([
      { name: 'my-api-00043-xyz', createdAt: '2026-12-19T09:55:00Z', trafficPercent: 100, ready: true },
      { name: 'my-api-00042-abc', createdAt: '2026-12-18T16:00:00Z', trafficPercent: 0, ready: true },
    ]),
  requestCounts: () =>
    Promise.resolve([{ responseClass: '5xx', periodMinutes: 15, points: [{ end: '2026-12-19T10:00:00Z', count: 87 }] }]),
  logs: () =>
    Promise.resolve({
      requests: [{ method: 'GET', route: '/v1/requests/:id', statusClass: '5xx', count: 87 }],
      system: [{ at: '2026-12-19T09:56:00Z', text: 'Container called exit(1).' }],
    }),
  applicationLogs: () =>
    Promise.resolve([
      { lastAt: '2026-12-19T10:01:00Z', severity: 'ERROR', text: 'PrismaClientKnownRequestError P1001 for <email>', count: 12 },
    ]),
  cloudRunConfig: () => Promise.resolve(fakeCloudRunConfig()),
  cloudSql: () => Promise.resolve(fakeCloudSql()),
  redis: () =>
    Promise.resolve({
      state: 'READY',
      statusMessage: null,
      tier: 'BASIC',
      memorySizeGb: 1,
      memoryUsageRatio: 0.12,
      redisVersion: 'REDIS_7_2',
      persistenceMode: 'RDB',
      authEnabled: true,
      transitEncryption: 'SERVER_AUTHENTICATION',
      replicaCount: 0,
      maxmemoryPolicy: 'noeviction',
      scheduledMaintenance: null,
    }),
  cloudRunJob: () =>
    Promise.resolve({
      latestExecution: { createdAt: '2026-12-19T09:50:00Z', completedAt: '2026-12-19T09:52:00Z', status: 'failed' },
      recentExecutions: [],
    }),
  ...overrides,
});

/** Options du diagnostic comme en service (composants réels du dépôt), budget court pour les tests. */
export function testDiagnoserOptions(overrides: Partial<DiagnoserOptions> = {}): DiagnoserOptions {
  return {
    env: 'dev',
    appRegion: 'europe-west9',
    targets: { ...DEFAULT_TARGETS, cloudSqlInstances: ['monapp-dev-db'] },
    components: repoPolicies().components,
    budgetMs: 5_000,
    dailyMaxCalls: 10,
    dailyMaxTokens: 100_000,
    lookbackMinutes: 300,
    maxToolCalls: 6,
    toolReserveMs: 0,
    ...overrides,
  };
}

/** Règles réelles du dépôt (policies/*.yaml). */
export function repoPolicies(): PolicySet {
  return loadPolicies(fileURLToPath(new URL('../../policies/', import.meta.url)));
}

/** Décideur sur les règles réelles, niveau L1 (comme en service). */
export function testDecider(repository: DecisionRepository, logger: Logger, now: () => Date, policies = repoPolicies()) {
  return new Decider(policies, repository, logger, { env: 'dev', configLevel: 'L1', allowlist: DEFAULT_TARGETS }, now);
}
