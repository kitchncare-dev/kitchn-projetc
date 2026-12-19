import { z } from 'zod';

import type { GcpHttp } from '../gcp/http.js';
import { routeTemplate, statusClass } from './privacy.js';

// Collecteurs en LECTURE SEULE (droits viewer posés par infra/modules/observability/sre-agent.tf). Chacun renvoie
// des valeurs typées et choisies ; aucune réponse brute d'API n'entre dans le contexte du modèle.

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

export interface MetricSeries {
  responseClass: string;
  /** Somme par tranche de 5 minutes, de la plus ancienne à la plus récente. */
  points: { end: string; count: number }[];
}

export interface CloudSqlState {
  state: string | null;
  tier: string | null;
  databaseVersion: string | null;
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
  cloudSql(project: string, instance: string, signal: AbortSignal): Promise<CloudSqlState>;
}

const MAX_SYSTEM_LOGS = 20;
const SYSTEM_LOG_MAX_LENGTH = 200;
const MAX_REQUEST_GROUPS = 30;

const serviceSchema = z.looseObject({
  trafficStatuses: z
    .array(z.looseObject({ revision: z.string().optional(), percent: z.number().optional() }))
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
        textPayload: z.string().optional(),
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
  settings: z.looseObject({ tier: z.string().optional() }).optional(),
});

const lastSegment = (name: string): string => name.split('/').pop() ?? name;

export class GcpCollectors implements Collectors {
  constructor(private readonly http: GcpHttp) {}

  async revisions(t: CloudRunTarget, signal: AbortSignal): Promise<Revision[]> {
    const base = `https://run.googleapis.com/v2/projects/${t.project}/locations/${t.location}/services/${t.service}`;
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

  async requestCounts(t: CloudRunTarget, since: Date, until: Date, signal: AbortSignal): Promise<MetricSeries[]> {
    const params = new URLSearchParams({
      filter: `metric.type="run.googleapis.com/request_count" AND resource.labels.service_name="${t.service}"`,
      'interval.startTime': since.toISOString(),
      'interval.endTime': until.toISOString(),
      'aggregation.alignmentPeriod': '300s',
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
      points: (series.points ?? [])
        .map((p) => ({ end: p.interval?.endTime ?? '', count: Number(p.value?.int64Value ?? 0) }))
        .filter((p) => p.end !== '' && Number.isFinite(p.count))
        .reverse()
        .slice(-12),
    }));
  }

  async logs(
    t: CloudRunTarget,
    since: Date,
    signal: AbortSignal,
  ): Promise<{ requests: RequestLogGroup[]; system: SystemLog[] }> {
    const requestsLog = `projects/${t.project}/logs/run.googleapis.com%2Frequests`;
    const systemLog = `projects/${t.project}/logs/run.googleapis.com%2Fvarlog%2Fsystem`;
    const raw = await this.http.post(
      'https://logging.googleapis.com/v2/entries:list',
      {
        resourceNames: [`projects/${t.project}`],
        filter: [
          'resource.type="cloud_run_revision"',
          `resource.labels.service_name="${t.service}"`,
          `timestamp>="${since.toISOString()}"`,
          `(logName="${requestsLog}" OR logName="${systemLog}")`,
        ].join(' AND '),
        orderBy: 'timestamp desc',
        pageSize: 500,
      },
      signal,
    );
    const groups = new Map<string, RequestLogGroup>();
    const system: SystemLog[] = [];
    for (const entry of entriesSchema.parse(raw).entries ?? []) {
      if (entry.logName === requestsLog && entry.httpRequest) {
        // Journal de requête : seulement méthode, gabarit de route et classe de statut, comptés
        const method = (entry.httpRequest.requestMethod ?? 'UNKNOWN').slice(0, 10);
        const route = routeTemplate(entry.httpRequest.requestUrl ?? '/');
        const cls = statusClass(entry.httpRequest.status);
        const key = `${method} ${route} ${cls}`;
        const group = groups.get(key) ?? { method, route, statusClass: cls, count: 0 };
        group.count += 1;
        groups.set(key, group);
      } else if (entry.logName === systemLog && entry.textPayload && system.length < MAX_SYSTEM_LOGS) {
        // Journal système de Cloud Run (démarrage, arrêt, mémoire, sonde) ; jamais le texte de l'application
        system.push({ at: entry.timestamp ?? '', text: entry.textPayload.slice(0, SYSTEM_LOG_MAX_LENGTH) });
      }
    }
    const requests = [...groups.values()].sort((a, b) => b.count - a.count).slice(0, MAX_REQUEST_GROUPS);
    return { requests, system };
  }

  async cloudSql(project: string, instance: string, signal: AbortSignal): Promise<CloudSqlState> {
    const raw = await this.http.get(
      `https://sqladmin.googleapis.com/v1/projects/${project}/instances/${instance}`,
      signal,
    );
    const sql = sqlSchema.parse(raw);
    return { state: sql.state ?? null, tier: sql.settings?.tier ?? null, databaseVersion: sql.databaseVersion ?? null };
  }
}
