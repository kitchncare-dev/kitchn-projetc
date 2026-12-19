import type { NormalizedAlert } from '../ingestion/event-parser.js';
import { applyAlert, incidentId, type IncidentRecord, type Transition } from './incident.js';

// Registre des incidents. Chaque message Pub/Sub n'est appliqué qu'une fois : son identifiant est enregistré
// dans la même transaction que l'incident (Pub/Sub peut livrer un message plusieurs fois).

export type RecordResult =
  | { duplicate: true }
  | { duplicate: false; incidentId: string; transition: Transition };

export interface KillSwitch {
  enabled: boolean;
  reason: string | null;
}

export interface IncidentRepository {
  recordAlert(alert: NormalizedAlert, messageId: string, now: Date): Promise<RecordResult>;
  recordHeartbeat(messageId: string, at: Date): Promise<{ duplicate: boolean }>;
  /** Interrupteur général (ADR 0020). Document absent ou illisible : considéré comme ACTIVÉ. */
  readKillSwitch(): Promise<KillSwitch>;
}

/** Registre en mémoire : tests et exécution locale. */
export class InMemoryIncidentRepository implements IncidentRepository {
  readonly incidents = new Map<string, IncidentRecord>();
  readonly processedMessages = new Set<string>();
  readonly heartbeats: Date[] = [];
  killSwitch: KillSwitch | null = { enabled: true, reason: 'Valeur initiale' };

  recordAlert(alert: NormalizedAlert, messageId: string, now: Date): Promise<RecordResult> {
    if (this.processedMessages.has(messageId)) return Promise.resolve({ duplicate: true });
    const id = incidentId(alert.project, alert.sourceIncidentId);
    const { record, transition } = applyAlert(this.incidents.get(id) ?? null, alert, now);
    this.incidents.set(id, record);
    this.processedMessages.add(messageId);
    return Promise.resolve({ duplicate: false, incidentId: id, transition });
  }

  recordHeartbeat(messageId: string, at: Date): Promise<{ duplicate: boolean }> {
    if (this.processedMessages.has(messageId)) return Promise.resolve({ duplicate: true });
    this.processedMessages.add(messageId);
    this.heartbeats.push(at);
    return Promise.resolve({ duplicate: false });
  }

  readKillSwitch(): Promise<KillSwitch> {
    return Promise.resolve(this.killSwitch ?? { enabled: true, reason: 'absent' });
  }
}
