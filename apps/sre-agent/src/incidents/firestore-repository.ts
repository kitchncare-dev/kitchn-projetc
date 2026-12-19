import { FieldValue, Firestore, Timestamp, type DocumentData } from '@google-cloud/firestore';

import type { NormalizedAlert } from '../ingestion/event-parser.js';
import { applyAlert, incidentId, type IncidentRecord } from './incident.js';
import {
  diagnosisId,
  type DiagnosisRecord,
  type IncidentRepository,
  type KillSwitch,
  type RecordResult,
} from './repository.js';

// Registre Firestore (projet AIOps, base « (default) », eur3). Collections :
//   incidents/{id}          un document par incident Monitoring
//   pubsub_messages/{id}    messages déjà appliqués (déduplication)
//   heartbeats/{date-heure}  battements (toutes les 6 h)
//   control/kill_switch     interrupteur général (posé par Terraform, activé)
//   diagnostics/{id}        diagnostics du modèle (lot 3), jamais exécutés
//   usage/{jour}            appels et jetons du modèle, pour le plafond du jour

const INCIDENTS = 'incidents';
const MESSAGES = 'pubsub_messages';
const HEARTBEATS = 'heartbeats';
const DIAGNOSES = 'diagnostics';
const USAGE = 'usage';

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
      return { duplicate: false, incidentId: id, transition, record } as const;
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

  async recentIncidents(policyName: string | null, excludeId: string, limit: number): Promise<IncidentRecord[]> {
    // Égalité seule (pas d'index composite) ; tri en mémoire sur un petit nombre de documents
    const snap = await this.db.collection(INCIDENTS).where('policyName', '==', policyName).limit(50).get();
    return snap.docs
      .map((d) => fromDocument(d.data()))
      .filter((i) => i.id !== excludeId)
      .sort((a, b) => b.openedAt.getTime() - a.openedAt.getTime())
      .slice(0, limit);
  }

  async reserveModelCall(day: string, maxCalls: number, maxTokens: number): Promise<boolean> {
    const ref = this.db.collection(USAGE).doc(day);
    return this.db.runTransaction(async (tx) => {
      const data = (await tx.get(ref)).data() ?? {};
      const calls = typeof data.calls === 'number' ? data.calls : 0;
      const tokens = typeof data.tokens === 'number' ? data.tokens : 0;
      if (calls >= maxCalls || tokens >= maxTokens) return false;
      tx.set(ref, { calls: calls + 1, tokens }, { merge: true });
      return true;
    });
  }

  async addModelTokens(day: string, tokens: number): Promise<void> {
    await this.db.collection(USAGE).doc(day).set({ tokens: FieldValue.increment(tokens) }, { merge: true });
  }

  async recordDiagnosis(record: DiagnosisRecord): Promise<void> {
    const id = diagnosisId(record);
    const batch = this.db.batch();
    batch.set(this.db.collection(DIAGNOSES).doc(id), {
      ...record,
      proposal: record.proposal ?? null,
      createdAt: Timestamp.fromDate(record.createdAt),
    });
    batch.set(
      this.db.collection(INCIDENTS).doc(record.incidentId),
      { diagnosisStatus: record.status, diagnosisId: id },
      { merge: true },
    );
    await batch.commit();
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
    documentation: typeof d.documentation === 'string' ? d.documentation : null,
    diagnosisStatus: (d.diagnosisStatus as IncidentRecord['diagnosisStatus'] | undefined) ?? null,
    diagnosisId: typeof d.diagnosisId === 'string' ? d.diagnosisId : null,
    openedAt: toDate(d.openedAt),
    resolvedAt: d.resolvedAt ? toDate(d.resolvedAt) : null,
    lastEventAt: toDate(d.lastEventAt),
    updatedAt: toDate(d.updatedAt),
  };
}

function toDate(value: unknown): Date {
  return value instanceof Timestamp ? value.toDate() : new Date(0);
}
