import type { GcpHttp } from '../gcp/http.js';
import { alignmentSeconds, GcpCollectors, groupApplicationLogs, shortImage } from './collectors.js';
import { findPersonalData } from './privacy.js';

// Réponses brutes réalistes (forme des API Cloud Run v2, Cloud SQL Admin v1, Memorystore v1) : l'extraction ne
// doit laisser passer aucune adresse e-mail, IP ou valeur de variable, sinon tout le diagnostic serait bloqué.
const runService = {
  name: 'projects/kitchn-dev-515310/locations/europe-west9/services/my-api',
  uri: 'https://my-api-300788231817.europe-west9.run.app',
  creator: 'jean.dupont@exemple.fr',
  lastModifier: 'sa-deploy@kitchn-dev-515310.iam.gserviceaccount.com',
  ingress: 'INGRESS_TRAFFIC_INTERNAL_ONLY',
  latestReadyRevision: 'projects/kitchn-dev-515310/locations/europe-west9/services/my-api/revisions/my-api-00043-xyz',
  latestCreatedRevision: 'projects/kitchn-dev-515310/locations/europe-west9/services/my-api/revisions/my-api-00044-new',
  terminalCondition: {
    type: 'Ready',
    state: 'CONDITION_FAILED',
    reason: 'ContainerMissing',
    message: 'Revision my-api-00044-new is not ready: container failed to start on 10.8.0.4 for jean@exemple.fr',
  },
  template: {
    serviceAccount: 'sa-api-runtime@kitchn-dev-515310.iam.gserviceaccount.com',
    timeout: '300s',
    maxInstanceRequestConcurrency: 80,
    scaling: { minInstanceCount: 0, maxInstanceCount: 3 },
    vpcAccess: { egress: 'PRIVATE_RANGES_ONLY', networkInterfaces: [{ network: 'vpc', subnetwork: 'sub' }] },
    volumes: [{ name: 'cloudsql', cloudSqlInstance: { instances: ['kitchn-dev-515310:europe-west9:monapp-dev-db'] } }],
    containers: [
      {
        image: 'europe-west9-docker.pkg.dev/kitchn-dev-515310/app/my-api@sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        resources: { limits: { cpu: '1', memory: '512Mi' }, cpuIdle: true },
        ports: [{ containerPort: 8080 }],
        env: [
          { name: 'DATABASE_HOST', value: '10.20.0.3' },
          { name: 'ADMIN_EMAIL', value: 'admin@kitchn.fr' },
          { name: 'REDIS_AUTH', valueSource: { secretKeyRef: { secret: 'redis-auth', version: 'latest' } } },
        ],
        startupProbe: { httpGet: { path: '/health?token=abc' }, periodSeconds: 10, failureThreshold: 3 },
      },
    ],
  },
};
const sqlInstance = {
  state: 'SUSPENDED',
  databaseVersion: 'POSTGRES_16',
  serviceAccountEmailAddress: 'p300788231817-abc@gcp-sa-cloud-sql.iam.gserviceaccount.com',
  ipAddresses: [{ type: 'PRIVATE', ipAddress: '10.20.0.3' }],
  connectionName: 'kitchn-dev-515310:europe-west9:monapp-dev-db',
  settings: {
    tier: 'db-f1-micro',
    activationPolicy: 'NEVER',
    dataDiskSizeGb: '10',
    storageAutoResize: true,
    ipConfiguration: { ipv4Enabled: false, privateNetwork: 'projects/kitchn-dev-515310/global/networks/vpc' },
    databaseFlags: [{ name: 'max_connections', value: '50' }],
    maintenanceWindow: { day: 7, hour: 3 },
  },
};
const sqlOperations = {
  items: [{ operationType: 'UPDATE', status: 'DONE', user: 'jean@exemple.fr', startTime: '2026-12-20T08:00:00Z' }],
};
const redisInstance = {
  name: 'projects/kitchn-dev-515310/locations/europe-west9/instances/queues-dev',
  host: '10.30.0.4',
  port: 6378,
  reservedIpRange: '10.30.0.0/29',
  state: 'READY',
  tier: 'BASIC',
  memorySizeGb: 1,
  redisVersion: 'REDIS_7_2',
  authEnabled: true,
  persistenceConfig: { persistenceMode: 'RDB' },
  redisConfigs: { 'maxmemory-policy': 'noeviction' },
};

function fakeHttp(): GcpHttp {
  return {
    get: (url: string) => {
      if (url.includes('run.googleapis.com')) return Promise.resolve(runService);
      if (url.includes('/operations')) return Promise.resolve(sqlOperations);
      if (url.includes('sqladmin')) return Promise.resolve(sqlInstance);
      if (url.includes('redis.googleapis.com')) return Promise.resolve(redisInstance);
      return Promise.reject(new Error(url));
    },
    post: () => Promise.reject(new Error('post')),
  };
}

const signal = AbortSignal.timeout(1000);
const target = { project: 'kitchn-dev-515310', location: 'europe-west9', service: 'my-api' };

describe('Collecteurs : configuration en direct', () => {
  const collectors = new GcpCollectors(fakeHttp());

  it('Cloud Run : champs utiles, noms de variables sans valeurs, compte sans adresse, aucune IP', async () => {
    const config = await collectors.cloudRunConfig(target, signal);
    expect(config).toMatchObject({
      ingress: 'INGRESS_TRAFFIC_INTERNAL_ONLY',
      latestReadyRevision: 'my-api-00043-xyz',
      latestCreatedRevision: 'my-api-00044-new',
      serviceAccount: 'sa-api-runtime',
      cloudSqlConnections: 1,
      containers: [
        {
          image: 'my-api@sha256:0123456789ab',
          envNames: ['DATABASE_HOST', 'ADMIN_EMAIL'],
          secretEnvNames: ['REDIS_AUTH'],
          startupProbe: 'http /health, période 10s, échecs 3',
        },
      ],
    });
    expect(config.conditions[0]?.message).toBe(
      'Revision my-api-00044-new is not ready: container failed to start on <ip> for <email>',
    );
    const serialized = JSON.stringify(config);
    expect(findPersonalData(serialized)).toBeNull();
    expect(serialized).not.toContain('admin@kitchn.fr');
    expect(serialized).not.toContain('redis-auth');
  });

  it('Cloud SQL et Redis : sans adresse IP ni compte, avec les opérations récentes sans leur auteur', async () => {
    const sql = await collectors.cloudSql('kitchn-dev-515310', 'monapp-dev-db', signal);
    expect(sql).toMatchObject({
      state: 'SUSPENDED',
      activationPolicy: 'NEVER',
      publicIpEnabled: false,
      recentOperations: [{ type: 'UPDATE', status: 'DONE', error: null }],
    });
    const redis = await collectors.redis('kitchn-dev-515310', 'europe-west9', 'queues-dev', signal);
    expect(redis).toMatchObject({ state: 'READY', maxmemoryPolicy: 'noeviction' });
    expect(findPersonalData(JSON.stringify([sql, redis]))).toBeNull();
  });

  it('job Cloud Run : dates et issue des exécutions seulement ; Redis : part de mémoire utilisée', async () => {
    const http = {
      get: (url: string) => {
        if (url.includes('/executions')) {
          return Promise.resolve({
            executions: [
              {
                createTime: '2026-12-24T06:23:00Z',
                failedCount: 1,
                conditions: [{ type: 'Completed', executionReason: 'NON_ZERO_EXIT_CODE', message: 'jean@exemple.fr' }],
              },
            ],
          });
        }
        if (url.includes('/jobs/')) {
          return Promise.resolve({ latestCreatedExecution: { createTime: '2026-12-24T06:23:00Z', completionStatus: 'EXECUTION_FAILED' } });
        }
        if (url.includes('timeSeries')) {
          return Promise.resolve({ timeSeries: [{ points: [{ value: { doubleValue: 0.61 } }, { value: { doubleValue: 0.853 } }] }] });
        }
        return Promise.resolve({ state: 'READY' });
      },
    } as unknown as GcpHttp;
    const collectors = new GcpCollectors(http);
    expect(await collectors.cloudRunJob('p', 'r', 'file-scanner-signatures', signal)).toEqual({
      latestExecution: { createdAt: '2026-12-24T06:23:00Z', completedAt: null, status: 'failed' },
      recentExecutions: [
        { createdAt: '2026-12-24T06:23:00Z', completedAt: null, succeededTasks: 0, failedTasks: 1, reason: 'NON_ZERO_EXIT_CODE' },
      ],
    });
    expect((await collectors.redis('p', 'r', 'queues-dev', signal)).memoryUsageRatio).toBe(0.85);
  });

  it('agrège les métriques en une vingtaine de points, quelle que soit la fenêtre', () => {
    const until = new Date('2026-12-20T12:00:00Z');
    expect(alignmentSeconds(new Date(until.getTime() - 3_600_000), until)).toBe(300);
    expect(alignmentSeconds(new Date(until.getTime() - 5 * 3_600_000), until)).toBe(900);
    expect(alignmentSeconds(new Date(until.getTime() - 24 * 3_600_000), until)).toBe(4500);
    expect(shortImage(undefined)).toBeNull();
  });
});

describe('Collecteurs : erreurs de l\u2019application', () => {
  it('masque, regroupe et écarte ce qui reste douteux', () => {
    const logs = groupApplicationLogs([
      {
        severity: 'ERROR',
        timestamp: '2026-12-20T10:00:02Z',
        textPayload: '\u001b[31m[Nest] 1  - ERROR\u001b[39m Utilisateur 3f2a1b4c-1111-2222-3333-444455556666 introuvable (jean@exemple.fr)',
      },
      {
        severity: 'ERROR',
        timestamp: '2026-12-20T10:00:01Z',
        textPayload: '[Nest] 1  - ERROR Utilisateur 9a9a9a9a-1111-2222-3333-444455556666 introuvable (marie@exemple.fr)',
      },
      { severity: 'WARNING', jsonPayload: { message: 'Connexion Redis perdue', error: { message: 'connect ECONNREFUSED 10.30.0.4:6378' } } },
      { severity: 'ERROR', textPayload: 'Appel refusé : Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.abcdefgh' },
      { severity: 'ERROR', textPayload: 'Rappel au 06 12 34 56 78 ou +44 20 7946 0958' },
      { severity: 'ERROR' },
    ]);
    expect(logs).toEqual([
      { lastAt: '2026-12-20T10:00:02Z', severity: 'ERROR', text: '[Nest] 1 - ERROR Utilisateur <id> introuvable (<email>)', count: 2 },
      { lastAt: '', severity: 'WARNING', text: 'Connexion Redis perdue | connect ECONNREFUSED <ip>:6378', count: 1 },
      { lastAt: '', severity: 'ERROR', text: 'Appel refusé : Authorization: <secret> <token>', count: 1 },
      { lastAt: '', severity: 'ERROR', text: 'Rappel au <phone> ou <phone>', count: 1 },
    ]);
    expect(findPersonalData(JSON.stringify(logs))).toBeNull();
  });

  it('lit aussi stderr sans gravité : l\u2019erreur qui empêche un service de démarrer', async () => {
    const filters: string[] = [];
    const http = {
      post: async (_url: string, body: { filter: string }) => {
        filters.push(body.filter);
        return { entries: [{ timestamp: '2026-12-23T10:00:00Z', textPayload: 'Error: JWT_SECRET est obligatoire' }] };
      },
    } as unknown as GcpHttp;
    const target = { project: 'kitchn-dev-515310', location: 'europe-west9', service: 'my-api-worker' };
    const logs = await new GcpCollectors(http).applicationLogs(target, new Date('2026-12-23T09:00:00Z'), signal);
    expect(filters).toHaveLength(1);
    expect(filters[0]).toContain(
      'AND (severity>=WARNING OR logName="projects/kitchn-dev-515310/logs/run.googleapis.com%2Fstderr") AND NOT logName=',
    );
    expect(logs).toEqual([{ lastAt: '2026-12-23T10:00:00Z', severity: 'DEFAULT', text: 'Error: JWT_SECRET est obligatoire', count: 1 }]);
  });

  it('garde au plus 50 groupes', () => {
    const entries = Array.from({ length: 80 }, (_, i) => ({ severity: 'ERROR', textPayload: `Erreur numéro ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}` }));
    expect(groupApplicationLogs(entries)).toHaveLength(50);
  });
});
