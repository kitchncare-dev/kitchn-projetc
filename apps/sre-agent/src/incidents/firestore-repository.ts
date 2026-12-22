import { FieldValue, Firestore, Timestamp, type DocumentData } from '@google-cloud/firestore';

import { INGRESS_VALUES, type CloudRunBaseline } from '../baselines/baseline.js';
import type { NormalizedAlert } from '../ingestion/event-parser.js';
import type { ActionRecord, BreakerState } from '../policy/engine.js';
import { applyAlert, incidentId, type IncidentRecord } from './incident.js';
import {
  diagnosisId,
  type ActionPatch,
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
//   control/circuit_breaker disjoncteur (lot 4) : ouvert par l'agent, réarmé par un humain (open=false, resetAt)
//   actions/{incident-runbook}  actions réservées par le moteur de règles (lot 4), exécutées au lot 5
//   locks/{cible}           verrou d'une cible tant qu'une action n'est pas terminée
//   policies/{version}      contenu des règles chargées (policies/*.yaml)
//   control/maintenance     mode maintenance {active, by, updatedAt} : posé par /shutdown, levé par /start_all
//   baselines/{service}     dernière configuration validée d'un service (ingress, min/max d'instances)

const INCIDENTS = 'incidents';
const MESSAGES = 'pubsub_messages';
const HEARTBEATS = 'heartbeats';
const DIAGNOSES = 'diagnostics';
const USAGE = 'usage';
const ACTIONS = 'actions';
const LOCKS = 'locks';
const POLICIES = 'policies';
const BASELINES = 'baselines';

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
      { diagnosisStatus: record.status, diagnosisId: id, decisionOutcome: record.decision.outcome },
      { merge: true },
    );
    await batch.commit();
  }

  async readBreaker(): Promise<BreakerState> {
    try {
      const data = (await this.db.collection('control').doc('circuit_breaker').get()).data();
      if (!data) return { open: false, resetAt: null };
      // Seule la valeur booléenne false le ferme ; tout autre contenu le laisse ouvert
      return { open: data.open !== false, resetAt: data.resetAt instanceof Timestamp ? data.resetAt.toDate() : null };
    } catch {
      return { open: true, resetAt: null };
    }
  }

  async openBreaker(reason: string, at: Date): Promise<void> {
    await this.db
      .collection('control')
      .doc('circuit_breaker')
      .set({ open: true, reason, openedAt: Timestamp.fromDate(at), by: 'sre-agent' }, { merge: true });
  }

  async recentActions(since: Date): Promise<ActionRecord[]> {
    const snap = await this.db.collection(ACTIONS).where('createdAt', '>=', Timestamp.fromDate(since)).get();
    return snap.docs.map((d) => actionFromDocument(d.id, d.data()));
  }

  async reserveAction(action: ActionRecord): Promise<boolean> {
    const actionRef = this.db.collection(ACTIONS).doc(action.id);
    const lockRef = this.db.collection(LOCKS).doc(action.target);
    return this.db.runTransaction(async (tx) => {
      const [actionSnap, lockSnap] = await Promise.all([tx.get(actionRef), tx.get(lockRef)]);
      if (actionSnap.exists) return false;
      const lock = lockSnap.data();
      if (lock && !(lock.lockedUntil instanceof Timestamp && lock.lockedUntil.toMillis() <= action.createdAt.getTime())) {
        // Verrou actif, ou illisible : jamais considéré comme libre
        return false;
      }
      tx.create(actionRef, {
        ...action,
        createdAt: Timestamp.fromDate(action.createdAt),
        lockedUntil: Timestamp.fromDate(action.lockedUntil),
      });
      tx.set(lockRef, { actionId: action.id, lockedUntil: Timestamp.fromDate(action.lockedUntil) });
      return true;
    });
  }

  async actionsByStatus(statuses: readonly ActionRecord['status'][]): Promise<ActionRecord[]> {
    if (statuses.length === 0) return [];
    const snap = await this.db.collection(ACTIONS).where('status', 'in', [...statuses]).get();
    return snap.docs.map((d) => actionFromDocument(d.id, d.data()));
  }

  async readIncident(id: string): Promise<IncidentRecord | null> {
    const snap = await this.db.collection(INCIDENTS).doc(id).get();
    const data = snap.data();
    return data ? fromDocument(data) : null;
  }

  async firingIncidents(): Promise<IncidentRecord[]> {
    const snap = await this.db.collection(INCIDENTS).where('state', '==', 'FIRING').limit(50).get();
    return snap.docs.map((d) => fromDocument(d.data()));
  }

  async findActionByToken(token: string): Promise<ActionRecord | null> {
    const snap = await this.db.collection(ACTIONS).where('approvalToken', '==', token).limit(1).get();
    const doc = snap.docs[0];
    return doc ? actionFromDocument(doc.id, doc.data()) : null;
  }

  async transitionAction(id: string, from: ActionRecord['status'], patch: ActionPatch): Promise<boolean> {
    const actionRef = this.db.collection(ACTIONS).doc(id);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(actionRef);
      const data = snap.data();
      if (!data || data.status !== from) return false;
      const lockRef = this.db.collection(LOCKS).doc(String(data.target));
      const lock = patch.lockedUntil ? (await tx.get(lockRef)).data() : undefined;
      tx.update(actionRef, {
        status: patch.status,
        ...(patch.humanConfirmed === undefined ? {} : { humanConfirmed: patch.humanConfirmed }),
        ...(patch.lockedUntil ? { lockedUntil: Timestamp.fromDate(patch.lockedUntil) } : {}),
        ...(patch.result === undefined ? {} : { result: patch.result.slice(0, 500) }),
        ...(patch.executionName === undefined ? {} : { executionName: patch.executionName }),
        ...(patch.finishedAt === undefined ? {} : { finishedAt: Timestamp.fromDate(patch.finishedAt) }),
        ...(patch.reopenCountAtFinish === undefined ? {} : { reopenCountAtFinish: patch.reopenCountAtFinish }),
        [`history.${patch.status}`]: Timestamp.fromDate(patch.at),
      });
      // Le verrou de la cible suit l'action qui le détient (jamais celui d'une autre action)
      if (patch.lockedUntil && lock?.actionId === id) {
        tx.update(lockRef, { lockedUntil: Timestamp.fromDate(patch.lockedUntil) });
      }
      return true;
    });
  }

  async setKillSwitch(enabled: boolean, reason: string, at: Date): Promise<void> {
    await this.db
      .collection('control')
      .doc('kill_switch')
      .set({ enabled, reason, updatedAt: Timestamp.fromDate(at), by: 'telegram' }, { merge: true });
  }

  async resetBreaker(at: Date): Promise<void> {
    await this.db
      .collection('control')
      .doc('circuit_breaker')
      .set({ open: false, resetAt: Timestamp.fromDate(at), by: 'telegram' }, { merge: true });
  }

  async readMaintenance(): Promise<boolean | null> {
    try {
      const data = (await this.db.collection('control').doc('maintenance').get()).data();
      // Document absent : pas de maintenance (Terraform le crée inactif)
      if (!data) return false;
      return data.active === true ? true : data.active === false ? false : null;
    } catch {
      return null;
    }
  }

  async setMaintenance(active: boolean, by: string, at: Date): Promise<void> {
    await this.db
      .collection('control')
      .doc('maintenance')
      .set({ active, by, updatedAt: Timestamp.fromDate(at) }, { merge: true });
  }

  async readBaseline(service: string): Promise<CloudRunBaseline | null> {
    const data = (await this.db.collection(BASELINES).doc(service).get()).data();
    if (!data) return null;
    const ingress = INGRESS_VALUES.find((v) => v === data.ingress);
    const { minInstances, maxInstances } = data;
    // Une référence incomplète ou incohérente n'est jamais utilisée
    if (
      !ingress ||
      !Number.isInteger(minInstances) ||
      !Number.isInteger(maxInstances) ||
      !(data.capturedAt instanceof Timestamp)
    ) {
      return null;
    }
    return {
      service,
      ingress,
      minInstances: minInstances as number,
      maxInstances: maxInstances as number,
      capturedAt: data.capturedAt.toDate(),
      by: data.by === 'owner' ? 'owner' : 'auto',
    };
  }

  async saveBaseline(baseline: CloudRunBaseline): Promise<void> {
    await this.db
      .collection(BASELINES)
      .doc(baseline.service)
      .set({ ...baseline, capturedAt: Timestamp.fromDate(baseline.capturedAt) });
  }

  async hasOpenIncident(): Promise<boolean> {
    const snap = await this.db.collection(INCIDENTS).where('state', '==', 'FIRING').limit(1).get();
    return !snap.empty;
  }

  async recordPolicyVersion(version: string, sources: Record<string, string>, at: Date): Promise<void> {
    const ref = this.db.collection(POLICIES).doc(version);
    await this.db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return;
      tx.create(ref, { ...sources, loadedAt: Timestamp.fromDate(at) });
    });
  }
}

function actionFromDocument(id: string, d: DocumentData): ActionRecord {
  return {
    id,
    incidentId: String(d.incidentId),
    runbook: d.runbook as ActionRecord['runbook'],
    target: String(d.target),
    status: d.status as ActionRecord['status'],
    createdAt: toDate(d.createdAt),
    // Un verrou illisible est considéré comme actif : jamais comme libre
    lockedUntil: d.lockedUntil instanceof Timestamp ? d.lockedUntil.toDate() : new Date(8.64e15),
    humanConfirmed: d.humanConfirmed === true,
    parameters: typeof d.parameters === 'object' && d.parameters !== null ? (d.parameters as Record<string, unknown>) : {},
    approvalToken: typeof d.approvalToken === 'string' ? d.approvalToken : null,
    policyVersion: typeof d.policyVersion === 'string' ? d.policyVersion : undefined,
    executionName: typeof d.executionName === 'string' ? d.executionName : null,
    finishedAt: d.finishedAt instanceof Timestamp ? d.finishedAt.toDate() : null,
    reopenCountAtFinish: typeof d.reopenCountAtFinish === 'number' ? d.reopenCountAtFinish : null,
  };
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
