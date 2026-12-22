import { z } from 'zod';

// Lecture d'un message poussé par Pub/Sub sur sre-alerts.
//
// Trois sortes de messages :
// - le battement de Cloud Scheduler (toutes les 6 h) (attribut ou champ `kind = "heartbeat"`) ;
// - le top de vérification de Cloud Scheduler (toutes les 5 min) (attribut ou champ `kind = "verify"`) : balayage
//   des actions à vérifier (src/verification) ;
// - une alerte Cloud Monitoring (canal de notification Pub/Sub).
//
// Le format exact des alertes Monitoring n'a pas pu être relu dans la documentation de Google depuis
// l'environnement de développement : la lecture est volontairement TOLÉRANTE. Elle n'exige que l'objet
// `incident` avec un identifiant et un état ; tout le reste est facultatif. À confirmer sur le premier message
// réel en dev (journal `alert_received`, plan AIOps, critère du lot 2).
// Un message illisible n'est jamais rejoué à l'infini : il est accusé et journalisé (`message_invalid`).

/** Enveloppe d'un message poussé par Pub/Sub. */
const pushEnvelopeSchema = z.object({
  message: z.object({
    data: z.string().optional(),
    attributes: z.record(z.string(), z.string()).optional(),
    messageId: z.string().min(1),
    publishTime: z.string().optional(),
  }),
  subscription: z.string().optional(),
});

const timestamp = z.union([z.number(), z.string()]).optional().nullable();

const monitoringIncidentSchema = z.looseObject({
  incident_id: z.string().min(1),
  state: z.string().min(1),
  scoping_project_id: z.string().optional(),
  policy_name: z.string().optional(),
  condition_name: z.string().optional(),
  summary: z.string().optional(),
  severity: z.string().optional(),
  url: z.string().optional(),
  started_at: timestamp,
  ended_at: timestamp,
  documentation: z.looseObject({ content: z.string().optional() }).optional().nullable(),
  resource: z
    .looseObject({
      type: z.string().optional(),
      labels: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
  // Étiquettes de la métrique (ex. service_name d'une métrique de journal regroupée par service)
  metric: z.looseObject({ labels: z.record(z.string(), z.unknown()).optional() }).optional().nullable(),
});

const monitoringPayloadSchema = z.looseObject({
  version: z.string().optional(),
  incident: monitoringIncidentSchema,
});

export type AlertState = 'FIRING' | 'RESOLVED';

/**
 * Étiquettes de ressource gardées : elles désignent un composant (service, instance, révision), jamais une
 * personne. Liste blanche (ADR 0019) : toute autre étiquette est écartée dès la réception.
 */
const RESOURCE_LABEL_ALLOWLIST = [
  'project_id',
  'location',
  'service_name',
  'revision_name',
  'configuration_name',
  'job_name',
  'database_id',
  'instance_id',
  'region',
  'subscription_id',
  'topic_id',
  'check_id',
  'host',
] as const;

const SUMMARY_MAX_LENGTH = 500;
const DOCUMENTATION_MAX_LENGTH = 2000;

export interface NormalizedAlert {
  /** Identifiant de l'incident côté Monitoring (même valeur à l'ouverture et à la fermeture). */
  sourceIncidentId: string;
  state: AlertState;
  /** Projet de l'application concerné. */
  project: string | null;
  policyName: string | null;
  conditionName: string | null;
  severity: string | null;
  summary: string | null;
  resourceType: string | null;
  resourceLabels: Record<string, string>;
  /** Documentation de la règle d'alerte (texte écrit par nous dans Terraform, ADR 0016), tronquée. */
  documentation: string | null;
  /** Moment de l'événement (ouverture ou fermeture), sinon de la publication. */
  occurredAt: Date;
}

export type ParsedMessage =
  | { kind: 'heartbeat'; messageId: string; occurredAt: Date }
  | { kind: 'verify'; messageId: string; occurredAt: Date }
  | { kind: 'alert'; messageId: string; alert: NormalizedAlert }
  | { kind: 'invalid'; messageId: string | null; reason: string; incidentKeys?: string[] };

export function parsePushMessage(body: unknown, now: Date = new Date()): ParsedMessage {
  const envelope = pushEnvelopeSchema.safeParse(body);
  if (!envelope.success) return { kind: 'invalid', messageId: null, reason: 'envelope' };
  const { message } = envelope.data;
  const messageId = message.messageId;
  const publishedAt = parseDate(message.publishTime) ?? now;

  if (message.attributes?.kind === 'heartbeat') {
    return { kind: 'heartbeat', messageId, occurredAt: publishedAt };
  }
  if (message.attributes?.kind === 'verify') {
    return { kind: 'verify', messageId, occurredAt: publishedAt };
  }

  const json = decodeData(message.data);
  if (json === undefined) return { kind: 'invalid', messageId, reason: 'data_not_json' };
  if (isRecord(json) && json.kind === 'heartbeat') {
    return { kind: 'heartbeat', messageId, occurredAt: publishedAt };
  }
  if (isRecord(json) && json.kind === 'verify') {
    return { kind: 'verify', messageId, occurredAt: publishedAt };
  }

  // Noms des champs reçus (jamais leurs valeurs) : de quoi corriger la lecture si le format diffère
  const incidentKeys = describeKeys(json);
  const payload = monitoringPayloadSchema.safeParse(json);
  if (!payload.success) return { kind: 'invalid', messageId, reason: 'not_monitoring_incident', incidentKeys };
  const incident = payload.data.incident;

  const state = mapState(incident.state);
  if (!state) return { kind: 'invalid', messageId, reason: 'unknown_state', incidentKeys };

  const eventTime = state === 'RESOLVED' ? incident.ended_at : incident.started_at;
  // Étiquettes de la ressource, complétées par celles de la métrique (même liste blanche, la ressource l'emporte)
  const resourceLabels = { ...pickLabels(incident.metric?.labels ?? undefined), ...pickLabels(incident.resource?.labels) };
  return {
    kind: 'alert',
    messageId,
    alert: {
      sourceIncidentId: incident.incident_id,
      state,
      project: incident.scoping_project_id ?? resourceLabels.project_id ?? null,
      policyName: incident.policy_name ?? null,
      conditionName: incident.condition_name ?? null,
      severity: incident.severity ?? null,
      summary: incident.summary ? incident.summary.slice(0, SUMMARY_MAX_LENGTH) : null,
      resourceType: incident.resource?.type ?? null,
      resourceLabels,
      documentation: incident.documentation?.content?.slice(0, DOCUMENTATION_MAX_LENGTH) ?? null,
      occurredAt: parseDate(eventTime) ?? publishedAt,
    },
  };
}

function decodeData(data: string | undefined): unknown {
  if (!data) return undefined;
  try {
    return JSON.parse(Buffer.from(data, 'base64').toString('utf8')) as unknown;
  } catch {
    return undefined;
  }
}

/** États connus d'un incident Monitoring (« open », « closed »), et variantes tolérées. Autre : refus. */
function mapState(raw: string): AlertState | null {
  const value = raw.trim().toLowerCase();
  if (value === 'open' || value === 'firing') return 'FIRING';
  if (value === 'closed' || value === 'resolved') return 'RESOLVED';
  return null;
}

/** Secondes depuis l'époque Unix (nombre ou chaîne de chiffres), ou date ISO. */
function parseDate(value: number | string | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const asNumber = typeof value === 'number' ? value : /^\d+$/.test(value) ? Number(value) : NaN;
  const date = Number.isFinite(asNumber) ? new Date(asNumber * 1000) : new Date(value);
  return Number.isNaN(date.getTime()) || asNumber === 0 ? null : date;
}

function pickLabels(labels: Record<string, unknown> | undefined): Record<string, string> {
  const kept: Record<string, string> = {};
  if (!labels) return kept;
  for (const key of RESOURCE_LABEL_ALLOWLIST) {
    const value = labels[key];
    if (typeof value === 'string' && value.length > 0) kept[key] = value.slice(0, 200);
  }
  return kept;
}

function describeKeys(json: unknown): string[] {
  if (!isRecord(json)) return [];
  const top = Object.keys(json).slice(0, 30);
  const incident = json.incident;
  const inner = isRecord(incident) ? Object.keys(incident).slice(0, 50).map((k) => `incident.${k}`) : [];
  return [...top, ...inner];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
