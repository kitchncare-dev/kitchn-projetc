import { createHash } from 'node:crypto';

import type { AlertState, NormalizedAlert } from '../ingestion/event-parser.js';

// Incident enregistré dans Firestore (collection `incidents`) et règles de passage d'un état à l'autre.
// Pur et sans accès au réseau : testé sans Firestore.

export interface IncidentRecord {
  id: string;
  sourceIncidentId: string;
  state: AlertState;
  project: string | null;
  policyName: string | null;
  conditionName: string | null;
  severity: string | null;
  summary: string | null;
  resourceType: string | null;
  resourceLabels: Record<string, string>;
  documentation: string | null;
  openedAt: Date;
  resolvedAt: Date | null;
  lastEventAt: Date;
  eventCount: number;
  reopenCount: number;
  /** Décision de l'agent. Lots 1 et 2 : toujours « observation », aucune action. */
  decision: 'observation_only';
  /** Diagnostic par le modèle (lot 3) : état du dernier diagnostic demandé pour cet incident. */
  diagnosisStatus: DiagnosisStatus | null;
  diagnosisId: string | null;
  updatedAt: Date;
}

export type DiagnosisStatus =
  | 'done'
  | 'invalid_output'
  | 'unavailable'
  | 'skipped_disabled'
  | 'skipped_pii'
  | 'skipped_budget';

/** Identifiant stable : le même incident Monitoring donne toujours le même document, quel que soit l'ordre des messages. */
export function incidentId(project: string | null, sourceIncidentId: string): string {
  const digest = createHash('sha256').update(`${project ?? '-'}\u0000${sourceIncidentId}`).digest('hex');
  return `inc-${digest.slice(0, 24)}`;
}

export type Transition = 'opened' | 'updated' | 'resolved' | 'reopened' | 'stale';

/**
 * Applique un événement d'alerte à l'incident existant (ou absent).
 * Un événement plus ancien que le dernier connu ne change pas l'état (messages reçus dans le désordre).
 */
export function applyAlert(
  current: IncidentRecord | null,
  alert: NormalizedAlert,
  now: Date,
): { record: IncidentRecord; transition: Transition } {
  const id = incidentId(alert.project, alert.sourceIncidentId);
  if (!current) {
    return {
      transition: alert.state === 'FIRING' ? 'opened' : 'resolved',
      record: {
        id,
        sourceIncidentId: alert.sourceIncidentId,
        state: alert.state,
        project: alert.project,
        policyName: alert.policyName,
        conditionName: alert.conditionName,
        severity: alert.severity,
        summary: alert.summary,
        resourceType: alert.resourceType,
        resourceLabels: alert.resourceLabels,
        documentation: alert.documentation,
        openedAt: alert.occurredAt,
        resolvedAt: alert.state === 'RESOLVED' ? alert.occurredAt : null,
        lastEventAt: alert.occurredAt,
        eventCount: 1,
        reopenCount: 0,
        decision: 'observation_only',
        diagnosisStatus: null,
        diagnosisId: null,
        updatedAt: now,
      },
    };
  }

  const counted = { ...current, eventCount: current.eventCount + 1, updatedAt: now };
  if (alert.occurredAt.getTime() < current.lastEventAt.getTime()) {
    return { transition: 'stale', record: counted };
  }

  const base: IncidentRecord = {
    ...counted,
    lastEventAt: alert.occurredAt,
    summary: alert.summary ?? current.summary,
    severity: alert.severity ?? current.severity,
  };
  if (alert.state === 'RESOLVED') {
    if (current.state === 'RESOLVED') return { transition: 'updated', record: base };
    return { transition: 'resolved', record: { ...base, state: 'RESOLVED', resolvedAt: alert.occurredAt } };
  }
  if (current.state === 'RESOLVED') {
    return {
      transition: 'reopened',
      record: { ...base, state: 'FIRING', resolvedAt: null, reopenCount: current.reopenCount + 1 },
    };
  }
  return { transition: 'updated', record: base };
}
