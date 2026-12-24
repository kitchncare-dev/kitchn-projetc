import { z } from 'zod';

import type { GcpHttp } from '../gcp/http.js';
import { routeTemplate, safeText, statusClass } from './privacy.js';

// Collecteurs en LECTURE SEULE (droits viewer posés par infra/modules/observability/sre-agent.tf). Chacun renvoie
// des valeurs typées et choisies champ par champ ; aucune réponse brute d'API n'entre dans le contexte du modèle.
// Exclus volontairement : valeurs des variables d'environnement, adresses IP, adresses e-mail (comptes de
// service : seule la partie avant « @ »), références de versions de secrets.

export interface Revision {
  name: string;
  createdAt: string | null;
  trafficPercent: number;
  ready: boolean | null;
}

export interface RequestLogGroup {
  method: string;
  route: string;
  statusClass: string;
  count: number;
}

export interface SystemLog {
  at: string;
  text: string;
}

/** Ligne d'erreur de l'application, masquée (ADR 0019), regroupée quand le texte masqué est identique. */
export interface ApplicationLog {
  lastAt: string;
  severity: string;
  text: string;
  count: number;
}

export interface MetricSeries {
  responseClass: string;
  /** Somme par tranche (`periodMinutes`), de la plus ancienne à la plus récente. */
  points: { end: string; count: number }[];
  periodMinutes: number;
}

export interface CloudSqlState {
  state: string | null;
  tier: string | null;
  databaseVersion: string | null;
}

export interface CloudSqlDetails extends CloudSqlState {
  availabilityType: string | null;
  activationPolicy: string | null;
  diskSizeGb: string | null;
  diskType: string | null;
  diskAutoResize: boolean | null;
  publicIpEnabled: boolean | null;
  backupEnabled: boolean | null;
  maintenanceWindow: { day: number | null; hour: number | null } | null;
  scheduledMaintenance: string | null;
  databaseFlags: { name: string; value: string }[];
  recentOperations: { type: string; status: string; startedAt: string | null; error: string | null }[];
}

export interface CloudRunConfig {
  ingress: string | null;
  latestReadyRevision: string | null;
  latestCreatedRevision: string | null;
  conditions: { type: string; state: string; reason: string | null; message: string | null }[];
  serviceAccount: string | null;
  minInstances: number | null;
  maxInstances: number | null;
  concurrency: number | null;
  timeout: string | null;
  vpcEgress: string | null;
  cloudSqlConnections: number;
  containers: {
    image: string | null;
    cpu: string | null;
    memory: string | null;
    cpuIdle: boolean | null;
    port: number | null;
    envNames: string[];
    secretEnvNames: string[];
    startupProbe: string | null;
    livenessProbe: string | null;
  }[];
}

export type JobExecutionStatus = 'succeeded' | 'failed' | 'running' | 'cancelled' | 'unknown';

/** Exécutions d'un job Cloud Run : dates et issue seulement, jamais ses journaux ni ses variables. */
export interface CloudRunJobState {
  latestExecution: { createdAt: string | null; completedAt: string | null; status: JobExecutionStatus } | null;
  recentExecutions: {
    createdAt: string | null;
    completedAt: string | null;
    succeededTasks: number;
    failedTasks: number;
    /** Code de Cloud Run (NonZeroExitCode…), pas le message. */
    reason: string | null;
  }[];
}

export interface RedisDetails {
  state: string | null;
  statusMessage: string | null;
  tier: string | null;
  memorySizeGb: number | null;
  /** Part de mémoire utilisée (0 à 1), plus haute valeur de la dernière heure ; null si illisible. */
  memoryUsageRatio: number | null;
  redisVersion: string | null;
  persistenceMode: string | null;
  authEnabled: boolean | null;
  transitEncryption: string | null;
  replicaCount: number | null;
  maxmemoryPolicy: string | null;
  scheduledMaintenance: string | null;
}

export interface CloudRunTarget {
  project: string;
  location: string;
  service: string;
}

export interface Collectors {
  revisions(target: CloudRunTarget, signal: AbortSignal): Promise<Revision[]>;
  requestCounts(target: CloudRunTarget, since: Date, until: Date, signal: AbortSignal): Promise<MetricSeries[]>;
  logs(
    target: CloudRunTarget,
    since: Date,
    signal: AbortSignal,
  ): Promise<{ requests: RequestLogGroup[]; system: SystemLog[] }>;
  /** Erreurs de l'application (WARNING et plus), texte masqué. */
  applicationLogs(target: CloudRunTarget, since: Date, signal: AbortSignal): Promise<ApplicationLog[]>;
  cloudRunConfig(target: CloudRunTarget, signal: AbortSignal): Promise<CloudRunConfig>;
  cloudSql(project: string, instance: string, signal: AbortSignal): Promise<CloudSqlDetails>;
  redis(project: string, location: string, instance: string, signal: AbortSignal): Promise<RedisDetails>;
  cloudRunJob(project: string, location: string, job: string, signal: AbortSignal): Promise<CloudRunJobState>;
}

const MAX_SYSTEM_LOGS = 20;
const SYSTEM_LOG_MAX_LENGTH = 200;
const MAX_REQUEST_GROUPS = 30;
export const MAX_APPLICATION_LOGS = 50;
const APPLICATION_LOG_MAX_LENGTH = 300;
/** Nombre de points gardés par série de métriques, quelle que soit la fenêtre. */
const METRIC_POINTS = 20;

const condition = z.looseObject({
  type: z.string().optional(),
  state: z.string().optional(),
  reason: z.string().optional(),
  message: z.string().optional(),
});
const probe = z
  .looseObject({
    httpGet: z.looseObject({ path: z.string().optional() }).optional(),
    tcpSocket: z.looseObject({}).optional(),
    grpc: z.looseObject({}).optional(),
    periodSeconds: z.number().optional(),
    failureThreshold: z.number().optional(),
    timeoutSeconds: z.number().optional(),
    initialDelaySeconds: z.number().optional(),
  })
  .optional();
const serviceSchema = z.looseObject({
  ingress: z.string().optional(),
  latestReadyRevision: z.string().optional(),
  latestCreatedRevision: z.string().optional(),
  terminalCondition: condition.optional(),
  conditions: z.array(condition).optional(),
  scaling: z.looseObject({ minInstanceCount: z.number().optional() }).optional(),
  trafficStatuses: z
    .array(z.looseObject({ revision: z.string().optional(), percent: z.number().optional() }))
    .optional(),
  template: z
    .looseObject({
      serviceAccount: z.string().optional(),
      timeout: z.string().optional(),
      maxInstanceRequestConcurrency: z.number().optional(),
      scaling: z
        .looseObject({ minInstanceCount: z.number().optional(), maxInstanceCount: z.number().optional() })
        .optional(),
      vpcAccess: z.looseObject({ egress: z.string().optional() }).optional(),
      volumes: z
        .array(z.looseObject({ cloudSqlInstance: z.looseObject({ instances: z.array(z.string()).optional() }).optional() }))
        .optional(),
      containers: z
        .array(
          z.looseObject({
            image: z.string().optional(),
            resources: z
              .looseObject({
                limits: z.record(z.string(), z.string()).optional(),
                cpuIdle: z.boolean().optional(),
              })
              .optional(),
            ports: z.array(z.looseObject({ containerPort: z.number().optional() })).optional(),
            env: z
              .array(z.looseObject({ name: z.string(), valueSource: z.looseObject({}).optional() }))
              .optional(),
            startupProbe: probe,
            livenessProbe: probe,
          }),
        )
        .optional(),
    })
    .optional(),
});
const revisionsSchema = z.looseObject({
  revisions: z
    .array(
      z.looseObject({
        name: z.string(),
        createTime: z.string().optional(),
        conditions: z.array(z.looseObject({ type: z.string().optional(), state: z.string().optional() })).optional(),
      }),
    )
    .optional(),
});
const timeSeriesSchema = z.looseObject({
  timeSeries: z
    .array(
      z.looseObject({
        metric: z.looseObject({ labels: z.record(z.string(), z.string()).optional() }).optional(),
        points: z
          .array(
            z.looseObject({
              interval: z.looseObject({ endTime: z.string().optional() }).optional(),
              value: z.looseObject({ int64Value: z.union([z.string(), z.number()]).optional() }).optional(),
            }),
          )
          .optional(),
      }),
    )
    .optional(),
});
const entriesSchema = z.looseObject({
  entries: z
    .array(
      z.looseObject({
        logName: z.string().optional(),
        timestamp: z.string().optional(),
        severity: z.string().optional(),
        textPayload: z.string().optional(),
        jsonPayload: z.record(z.string(), z.unknown()).optional(),
        httpRequest: z
          .looseObject({
            requestMethod: z.string().optional(),
            requestUrl: z.string().optional(),
            status: z.number().optional(),
          })
          .optional(),
      }),
    )
    .optional(),
});
const sqlSchema = z.looseObject({
  state: z.string().optional(),
  databaseVersion: z.string().optional(),
  scheduledMaintenance: z.looseObject({ startTime: z.string().optional() }).optional(),
  settings: z
    .looseObject({
      tier: z.string().optional(),
      availabilityType: z.string().optional(),
      activationPolicy: z.string().optional(),
      dataDiskSizeGb: z.union([z.string(), z.number()]).optional(),
      dataDiskType: z.string().optional(),
      storageAutoResize: z.boolean().optional(),
      ipConfiguration: z.looseObject({ ipv4Enabled: z.boolean().optional() }).optional(),
      backupConfiguration: z.looseObject({ enabled: z.boolean().optional() }).optional(),
      maintenanceWindow: z.looseObject({ day: z.number().optional(), hour: z.number().optional() }).optional(),
      databaseFlags: z.array(z.looseObject({ name: z.string(), value: z.string().optional() })).optional(),
    })
    .optional(),
});
const sqlOperationsSchema = z.looseObject({
  items: z
    .array(
      z.looseObject({
        operationType: z.string().optional(),
        status: z.string().optional(),
        startTime: z.string().optional(),
        error: z.looseObject({ errors: z.array(z.looseObject({ code: z.string().optional() })).optional() }).optional(),
      }),
    )
    .optional(),
});
const redisSchema = z.looseObject({
  state: z.string().optional(),
  statusMessage: z.string().optional(),
  tier: z.string().optional(),
  memorySizeGb: z.number().optional(),
  redisVersion: z.string().optional(),
  persistenceConfig: z.looseObject({ persistenceMode: z.string().optional() }).optional(),
  authEnabled: z.boolean().optional(),
  transitEncryptionMode: z.string().optional(),
  replicaCount: z.number().optional(),
  redisConfigs: z.record(z.string(), z.string()).optional(),
  maintenanceSchedule: z.looseObject({ startTime: z.string().optional() }).optional(),
});

const jobSchema = z.looseObject({
  latestCreatedExecution: z
    .looseObject({
      createTime: z.string().optional(),
      completionTime: z.string().optional(),
      completionStatus: z.string().optional(),
    })
    .optional(),
});
const executionsSchema = z.looseObject({
  executions: z
    .array(
      z.looseObject({
        createTime: z.string().optional(),
        completionTime: z.string().optional(),
        succeededCount: z.number().optional(),
        failedCount: z.number().optional(),
        conditions: z
          .array(z.looseObject({ type: z.string().optional(), executionReason: z.string().optional() }))
          .optional(),
      }),
    )
    .optional(),
});
const gaugeSchema = z.looseObject({
  timeSeries: z
    .array(
      z.looseObject({
        points: z.array(z.looseObject({ value: z.looseObject({ doubleValue: z.number().optional() }).optional() })).optional(),
      }),
    )
    .optional(),
});
const EXECUTION_STATUSES: Record<string, JobExecutionStatus> = {
  EXECUTION_SUCCEEDED: 'succeeded',
  EXECUTION_FAILED: 'failed',
  EXECUTION_RUNNING: 'running',
  EXECUTION_PENDING: 'running',
  EXECUTION_CANCELLED: 'cancelled',
};

const lastSegment = (name: string): string => name.split('/').pop() ?? name;
const short = (text: string | undefined, max: number): string | null => (text ? safeText(text, max) : null);

/** Image sans le chemin du dépôt et avec une empreinte courte : « my-api@sha256:0123456789ab » ou « my-api:tag ». */
export function shortImage(image: string | undefined): string | null {
  if (!image) return null;
  const name = lastSegment(image);
  const at = name.indexOf('@sha256:');
  return (at >= 0 ? name.slice(0, at + 8 + 12) : name).slice(0, 120);
}

/** Compte de service : seulement le nom avant « @ » (l'adresse complète a la forme d'une adresse e-mail). */
export function accountName(email: string | undefined): string | null {
  return email ? (email.split('@')[0] ?? null) : null;
}

function describeProbe(p: z.infer<typeof probe>): string | null {
  if (!p) return null;
  const kind = p.httpGet ? `http ${routeTemplate(p.httpGet.path ?? '/')}` : p.tcpSocket ? 'tcp' : p.grpc ? 'grpc' : 'autre';
  const timing = [
    p.initialDelaySeconds !== undefined ? `délai ${p.initialDelaySeconds}s` : null,
    p.periodSeconds !== undefined ? `période ${p.periodSeconds}s` : null,
    p.timeoutSeconds !== undefined ? `attente ${p.timeoutSeconds}s` : null,
    p.failureThreshold !== undefined ? `échecs ${p.failureThreshold}` : null,
  ].filter((v) => v !== null);
  return [kind, ...timing].join(', ');
}

/** Texte lisible d'une entrée de journal d'application (texte brut ou message d'un journal JSON). */
function entryText(entry: { textPayload?: string; jsonPayload?: Record<string, unknown> }): string | null {
  if (entry.textPayload) return entry.textPayload;
  const json = entry.jsonPayload;
  if (!json) return null;
  const pick = (v: unknown) => (typeof v === 'string' && v.length > 0 ? v : null);
  const nested = (v: unknown) => (v && typeof v === 'object' ? pick((v as Record<string, unknown>).message) : null);
  const parts = [pick(json.message) ?? pick(json.msg), nested(json.error) ?? nested(json.err), pick(json.context)];
  const text = parts.filter((p) => p !== null).join(' | ');
  return text.length > 0 ? text : null;
}

/** Durée d'agrégation des métriques : environ 20 points sur la fenêtre, par multiples de 5 minutes. */
export function alignmentSeconds(since: Date, until: Date): number {
  const window = Math.max(300, (until.getTime() - since.getTime()) / 1000);
  return Math.max(300, Math.ceil(window / METRIC_POINTS / 300) * 300);
}

export class GcpCollectors implements Collectors {
  constructor(private readonly http: GcpHttp) {}

  private serviceUrl(t: CloudRunTarget): string {
    return `https://run.googleapis.com/v2/projects/${t.project}/locations/${t.location}/services/${t.service}`;
  }

  async revisions(t: CloudRunTarget, signal: AbortSignal): Promise<Revision[]> {
    const base = this.serviceUrl(t);
    const [service, list] = await Promise.all([
      this.http.get(base, signal).then((r) => serviceSchema.parse(r)),
      this.http.get(`${base}/revisions?pageSize=10`, signal).then((r) => revisionsSchema.parse(r)),
    ]);
    const traffic = new Map<string, number>();
    for (const status of service.trafficStatuses ?? []) {
      if (status.revision) traffic.set(status.revision, (traffic.get(status.revision) ?? 0) + (status.percent ?? 0));
    }
    return (list.revisions ?? []).map((r) => {
      const name = lastSegment(r.name);
      const ready = r.conditions?.find((c) => c.type === 'Ready')?.state;
      return {
        name,
        createdAt: r.createTime ?? null,
        trafficPercent: traffic.get(name) ?? 0,
        ready: ready === undefined ? null : ready === 'CONDITION_SUCCEEDED',
      };
    });
  }

  async cloudRunConfig(t: CloudRunTarget, signal: AbortSignal): Promise<CloudRunConfig> {
    const s = serviceSchema.parse(await this.http.get(this.serviceUrl(t), signal));
    const conditions = [...(s.terminalCondition ? [s.terminalCondition] : []), ...(s.conditions ?? [])]
      .slice(0, 6)
      .map((c) => ({
        type: c.type ?? 'unknown',
        state: c.state ?? 'unknown',
        reason: c.reason ?? null,
        message: short(c.message, 200),
      }));
    const template = s.template;
    return {
      ingress: s.ingress ?? null,
      latestReadyRevision: s.latestReadyRevision ? lastSegment(s.latestReadyRevision) : null,
      latestCreatedRevision: s.latestCreatedRevision ? lastSegment(s.latestCreatedRevision) : null,
      conditions,
      serviceAccount: accountName(template?.serviceAccount),
      minInstances: template?.scaling?.minInstanceCount ?? s.scaling?.minInstanceCount ?? null,
      maxInstances: template?.scaling?.maxInstanceCount ?? null,
      concurrency: template?.maxInstanceRequestConcurrency ?? null,
      timeout: template?.timeout ?? null,
      vpcEgress: template?.vpcAccess?.egress ?? null,
      cloudSqlConnections: (template?.volumes ?? []).reduce(
        (n, v) => n + (v.cloudSqlInstance?.instances?.length ?? 0),
        0,
      ),
      containers: (template?.containers ?? []).slice(0, 3).map((c) => {
        const env = c.env ?? [];
        return {
          image: shortImage(c.image),
          cpu: c.resources?.limits?.cpu ?? null,
          memory: c.resources?.limits?.memory ?? null,
          cpuIdle: c.resources?.cpuIdle ?? null,
          port: c.ports?.[0]?.containerPort ?? null,
          // Noms seulement, jamais les valeurs
          envNames: env.filter((e) => !e.valueSource).map((e) => e.name.slice(0, 60)).slice(0, 60),
          secretEnvNames: env.filter((e) => e.valueSource).map((e) => e.name.slice(0, 60)).slice(0, 60),
          startupProbe: describeProbe(c.startupProbe),
          livenessProbe: describeProbe(c.livenessProbe),
        };
      }),
    };
  }

  async requestCounts(t: CloudRunTarget, since: Date, until: Date, signal: AbortSignal): Promise<MetricSeries[]> {
    const period = alignmentSeconds(since, until);
    const params = new URLSearchParams({
      filter: `metric.type="run.googleapis.com/request_count" AND resource.labels.service_name="${t.service}"`,
      'interval.startTime': since.toISOString(),
      'interval.endTime': until.toISOString(),
      'aggregation.alignmentPeriod': `${period}s`,
      'aggregation.perSeriesAligner': 'ALIGN_SUM',
      'aggregation.crossSeriesReducer': 'REDUCE_SUM',
      'aggregation.groupByFields': 'metric.labels.response_code_class',
    });
    const raw = await this.http.get(
      `https://monitoring.googleapis.com/v3/projects/${t.project}/timeSeries?${params.toString()}`,
      signal,
    );
    return (timeSeriesSchema.parse(raw).timeSeries ?? []).map((series) => ({
      responseClass: series.metric?.labels?.response_code_class ?? 'unknown',
      periodMinutes: period / 60,
      points: (series.points ?? [])
        .map((p) => ({ end: p.interval?.endTime ?? '', count: Number(p.value?.int64Value ?? 0) }))
        .filter((p) => p.end !== '' && Number.isFinite(p.count))
        .reverse()
        .slice(-(METRIC_POINTS + 1)),
    }));
  }

  private async entries(t: CloudRunTarget, since: Date, extra: string, pageSize: number, signal: AbortSignal) {
    const raw = await this.http.post(
      'https://logging.googleapis.com/v2/entries:list',
      {
        resourceNames: [`projects/${t.project}`],
        filter: [
          'resource.type="cloud_run_revision"',
          `resource.labels.service_name="${t.service}"`,
          `timestamp>="${since.toISOString()}"`,
          extra,
        ].join(' AND '),
        orderBy: 'timestamp desc',
        pageSize,
      },
      signal,
    );
    return entriesSchema.parse(raw).entries ?? [];
  }

  async logs(
    t: CloudRunTarget,
    since: Date,
    signal: AbortSignal,
  ): Promise<{ requests: RequestLogGroup[]; system: SystemLog[] }> {
    const requestsLog = `projects/${t.project}/logs/run.googleapis.com%2Frequests`;
    const systemLog = `projects/${t.project}/logs/run.googleapis.com%2Fvarlog%2Fsystem`;
    // Deux requêtes : sur 5 h, les journaux de requête noieraient les journaux système
    const [requestEntries, systemEntries] = await Promise.all([
      this.entries(t, since, `logName="${requestsLog}"`, 500, signal),
      this.entries(t, since, `logName="${systemLog}"`, MAX_SYSTEM_LOGS * 2, signal),
    ]);
    const groups = new Map<string, RequestLogGroup>();
    for (const entry of requestEntries) {
      if (!entry.httpRequest) continue;
      // Journal de requête : seulement méthode, gabarit de route et classe de statut, comptés
      const method = (entry.httpRequest.requestMethod ?? 'UNKNOWN').slice(0, 10);
      const route = routeTemplate(entry.httpRequest.requestUrl ?? '/');
      const cls = statusClass(entry.httpRequest.status);
      const key = `${method} ${route} ${cls}`;
      const group = groups.get(key) ?? { method, route, statusClass: cls, count: 0 };
      group.count += 1;
      groups.set(key, group);
    }
    const system: SystemLog[] = [];
    for (const entry of systemEntries) {
      if (system.length >= MAX_SYSTEM_LOGS) break;
      // Journal système de Cloud Run (démarrage, arrêt, mémoire, sonde), masqué comme le reste
      const text = short(entry.textPayload, SYSTEM_LOG_MAX_LENGTH);
      if (text) system.push({ at: entry.timestamp ?? '', text });
    }
    const requests = [...groups.values()].sort((a, b) => b.count - a.count).slice(0, MAX_REQUEST_GROUPS);
    return { requests, system };
  }

  async applicationLogs(t: CloudRunTarget, since: Date, signal: AbortSignal): Promise<ApplicationLog[]> {
    const entries = await this.entries(
      t,
      since,
      [
        // Cloud Run ne donne pas de gravité à un texte simple (DEFAULT) : l'API et le worker écrivent leurs erreurs
        // et leurs arrêts au démarrage sur stderr, sans gravité. Filtrer sur la seule gravité les cacherait.
        `(severity>=WARNING OR logName="projects/${t.project}/logs/run.googleapis.com%2Fstderr")`,
        `NOT logName="projects/${t.project}/logs/run.googleapis.com%2Frequests"`,
        `NOT logName="projects/${t.project}/logs/run.googleapis.com%2Fvarlog%2Fsystem"`,
      ].join(' AND '),
      200,
      signal,
    );
    return groupApplicationLogs(entries);
  }

  async cloudSql(project: string, instance: string, signal: AbortSignal): Promise<CloudSqlDetails> {
    const base = `https://sqladmin.googleapis.com/v1/projects/${project}`;
    const [raw, ops] = await Promise.all([
      this.http.get(`${base}/instances/${instance}`, signal),
      this.http
        .get(`${base}/operations?instance=${encodeURIComponent(instance)}&maxResults=5`, signal)
        .then((r) => sqlOperationsSchema.parse(r).items ?? [])
        .catch(() => []),
    ]);
    const sql = sqlSchema.parse(raw);
    const settings = sql.settings;
    return {
      state: sql.state ?? null,
      tier: settings?.tier ?? null,
      databaseVersion: sql.databaseVersion ?? null,
      availabilityType: settings?.availabilityType ?? null,
      activationPolicy: settings?.activationPolicy ?? null,
      diskSizeGb: settings?.dataDiskSizeGb === undefined ? null : String(settings.dataDiskSizeGb),
      diskType: settings?.dataDiskType ?? null,
      diskAutoResize: settings?.storageAutoResize ?? null,
      publicIpEnabled: settings?.ipConfiguration?.ipv4Enabled ?? null,
      backupEnabled: settings?.backupConfiguration?.enabled ?? null,
      maintenanceWindow: settings?.maintenanceWindow
        ? { day: settings.maintenanceWindow.day ?? null, hour: settings.maintenanceWindow.hour ?? null }
        : null,
      scheduledMaintenance: sql.scheduledMaintenance?.startTime ?? null,
      databaseFlags: (settings?.databaseFlags ?? []).slice(0, 20).map((f) => ({
        name: f.name.slice(0, 60),
        value: safeText(f.value ?? '', 60) ?? '<masqué>',
      })),
      // Opérations récentes (redémarrage, mise à jour, sauvegarde…), sans l'auteur
      recentOperations: ops.map((o) => ({
        type: o.operationType ?? 'unknown',
        status: o.status ?? 'unknown',
        startedAt: o.startTime ?? null,
        error: o.error?.errors?.[0]?.code ?? null,
      })),
    };
  }

  async redis(project: string, location: string, instance: string, signal: AbortSignal): Promise<RedisDetails> {
    const name = `projects/${project}/locations/${location}/instances/${instance}`;
    const [raw, memoryUsageRatio] = await Promise.all([
      this.http.get(`https://redis.googleapis.com/v1/${name}`, signal),
      this.redisMemoryRatio(project, name, signal).catch(() => null),
    ]);
    const r = redisSchema.parse(raw);
    // Adresse IP, port et plage réservée exclus
    return {
      state: r.state ?? null,
      statusMessage: short(r.statusMessage, 200),
      tier: r.tier ?? null,
      memorySizeGb: r.memorySizeGb ?? null,
      memoryUsageRatio,
      redisVersion: r.redisVersion ?? null,
      persistenceMode: r.persistenceConfig?.persistenceMode ?? null,
      authEnabled: r.authEnabled ?? null,
      transitEncryption: r.transitEncryptionMode ?? null,
      replicaCount: r.replicaCount ?? null,
      maxmemoryPolicy: r.redisConfigs?.['maxmemory-policy'] ?? null,
      scheduledMaintenance: r.maintenanceSchedule?.startTime ?? null,
    };
  }

  private async redisMemoryRatio(project: string, instanceId: string, signal: AbortSignal): Promise<number | null> {
    const until = new Date();
    const params = new URLSearchParams({
      filter: `metric.type="redis.googleapis.com/stats/memory/usage_ratio" AND resource.labels.instance_id="${instanceId}"`,
      'interval.startTime': new Date(until.getTime() - 3_600_000).toISOString(),
      'interval.endTime': until.toISOString(),
      'aggregation.alignmentPeriod': '300s',
      'aggregation.perSeriesAligner': 'ALIGN_MAX',
    });
    const raw = await this.http.get(
      `https://monitoring.googleapis.com/v3/projects/${project}/timeSeries?${params.toString()}`,
      signal,
    );
    const values = (gaugeSchema.parse(raw).timeSeries ?? [])
      .flatMap((s) => s.points ?? [])
      .map((p) => p.value?.doubleValue)
      .filter((v) => v !== undefined);
    return values.length > 0 ? Math.round(Math.max(...values) * 100) / 100 : null;
  }

  async cloudRunJob(project: string, location: string, job: string, signal: AbortSignal): Promise<CloudRunJobState> {
    const base = `https://run.googleapis.com/v2/projects/${project}/locations/${location}/jobs/${job}`;
    const [state, list] = await Promise.all([
      this.http.get(base, signal).then((r) => jobSchema.parse(r)),
      this.http
        .get(`${base}/executions?pageSize=5`, signal)
        .then((r) => executionsSchema.parse(r).executions ?? [])
        .catch(() => []),
    ]);
    const latest = state.latestCreatedExecution;
    return {
      latestExecution: latest
        ? {
            createdAt: latest.createTime ?? null,
            completedAt: latest.completionTime ?? null,
            status: EXECUTION_STATUSES[latest.completionStatus ?? ''] ?? 'unknown',
          }
        : null,
      recentExecutions: list.slice(0, 5).map((e) => ({
        createdAt: e.createTime ?? null,
        completedAt: e.completionTime ?? null,
        succeededTasks: e.succeededCount ?? 0,
        failedTasks: e.failedCount ?? 0,
        reason: short(e.conditions?.find((c) => c.executionReason)?.executionReason, 60),
      })),
    };
  }
}

/** Regroupe les erreurs de l'application par texte masqué ; au plus 50 groupes, les plus récents d'abord. */
export function groupApplicationLogs(entries: z.infer<typeof entriesSchema>['entries']): ApplicationLog[] {
  const groups = new Map<string, ApplicationLog>();
  for (const entry of entries ?? []) {
    const raw = entryText(entry);
    const text = raw ? safeText(raw, APPLICATION_LOG_MAX_LENGTH) : null;
    if (!text) continue;
    const severity = (entry.severity ?? 'DEFAULT').slice(0, 12);
    const key = `${severity} ${text}`;
    const group = groups.get(key);
    if (group) {
      group.count += 1;
    } else if (groups.size < MAX_APPLICATION_LOGS) {
      groups.set(key, { lastAt: entry.timestamp ?? '', severity, text, count: 1 });
    }
  }
  return [...groups.values()];
}
