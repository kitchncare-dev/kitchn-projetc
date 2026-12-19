import { Firestore, Timestamp, type DocumentData } from '@google-cloud/firestore';

import type { NormalizedAlert } from '../ingestion/event-parser.js';
import { applyAlert, incidentId, type IncidentRecord } from './incident.js';
import type { IncidentRepository, KillSwitch, RecordResult } from './repository.js';

// Registre Firestore (projet AIOps, base « (default) », eur3). Collections :
//   incidents/{id}          un document par incident Monitoring
//   pubsub_messages/{id}    messages déjà appliqués (déduplication)
//   heartbeats/{date-heure}  battements (toutes les 6 h)
//   control/kill_switch     interrupteur général (posé par Terraform, activé)

const INCIDENTS = 'incidents';
const MESSAGES = 'pubsub_messages';
const HEARTBEATS = 'heartbeats';

export class FirestoreIncidentRepository implements IncidentRepository {
  constructor(private readonly db: Firestore) {}

  async recordAlert(alert: NormalizedAlert, messageId: string, now: Date): Promise<RecordResult> {
    const id = incidentId(alert.project, alert.sourceIncidentId);
    const incidentRef = this.db.collection(INCIDENTS).doc(id);
    const messageRef = this.db.collection(MESSAGES).doc(messageId);
    return this.db.runTransaction(async (tx) => {
      const [messageSnap, incidentSnap] = await Promise.all([tx.get(messageRef), tx.get(incidentRef)]);
      if (messageSnap.exists) return { duplicate: true } as const;
      const current = incidentSnap.exists ? fromDocument(incidentSnap.data() ?? {}) : null;
      const { record, transition } = applyAlert(current, alert, now);
      tx.set(incidentRef, toDocument(record));
      tx.create(messageRef, { kind: 'alert', incidentId: id, receivedAt: Timestamp.fromDate(now) });
      return { duplicate: false, incidentId: id, transition } as const;
    });
  }

  async recordHeartbeat(messageId: string, at: Date): Promise<{ duplicate: boolean }> {
    const messageRef = this.db.collection(MESSAGES).doc(messageId);
    const heartbeatRef = this.db.collection(HEARTBEATS).doc(at.toISOString().slice(0, 13));
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(messageRef);
      if (snap.exists) return { duplicate: true };
      tx.create(messageRef, { kind: 'heartbeat', receivedAt: Timestamp.fromDate(at) });
      tx.set(heartbeatRef, { at: Timestamp.fromDate(at) });
      return { duplicate: false };
    });
  }

  async readKillSwitch(): Promise<KillSwitch> {
    try {
      const snap = await this.db.collection('control').doc('kill_switch').get();
      const data = snap.data();
      if (!data) return { enabled: true, reason: 'document absent' };
      // Seule la valeur booléenne false désactive l'interrupteur ; tout autre contenu le laisse activé.
      return {
        enabled: data.enabled !== false,
        reason: typeof data.reason === 'string' ? data.reason : null,
      };
    } catch {
      return { enabled: true, reason: 'lecture impossible' };
    }
  }
}

function toDocument(r: IncidentRecord): DocumentData {
  return {
    ...r,
    openedAt: Timestamp.fromDate(r.openedAt),
    resolvedAt: r.resolvedAt ? Timestamp.fromDate(r.resolvedAt) : null,
    lastEventAt: Timestamp.fromDate(r.lastEventAt),
    updatedAt: Timestamp.fromDate(r.updatedAt),
  };
}

function fromDocument(d: DocumentData): IncidentRecord {
  return {
    ...(d as IncidentRecord),
    openedAt: toDate(d.openedAt),
    resolvedAt: d.resolvedAt ? toDate(d.resolvedAt) : null,
    lastEventAt: toDate(d.lastEventAt),
    updatedAt: toDate(d.updatedAt),
  };
}

function toDate(value: unknown): Date {
  return value instanceof Timestamp ? value.toDate() : new Date(0);
}
