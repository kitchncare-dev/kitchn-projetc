import type { Diagnoser } from '../diagnostics/diagnoser.js';
import type { IncidentRepository } from '../incidents/repository.js';
import type { Logger } from '../observability/logger.js';
import { parsePushMessage } from './event-parser.js';

// Traitement d'un message de sre-alerts : lire, enregistrer, journaliser (lot 2), puis, à l'ouverture ou à la
// réouverture d'un incident, demander un diagnostic au modèle (lot 3). Aucune action : la décision est
// « observation seulement » (niveau L1, ADR 0022).
//
// Réponse attendue par Pub/Sub :
//   'ack'   : message traité, ou illisible (inutile de le rejouer) ;
//   'retry' : erreur passagère (Firestore) ; après 5 tentatives, le message part au rebut (alerte directe).

export type HandleOutcome = 'ack' | 'retry';

export interface AlertHandlerDeps {
  repository: IncidentRepository;
  logger: Logger;
  monitoredProjects: readonly string[];
  /** Absent : pas de diagnostic (lot 2 seul). */
  diagnoser?: Diagnoser;
  now?: () => Date;
}

export async function handlePushMessage(body: unknown, deps: AlertHandlerDeps): Promise<HandleOutcome> {
  const now = deps.now?.() ?? new Date();
  const parsed = parsePushMessage(body, now);

  if (parsed.kind === 'invalid') {
    // ERROR (et non WARNING) : une alerte réelle mal lue serait perdue en silence ; l'alerte « erreurs du
    // service » de la surveillance de l'agent la signale.
    deps.logger.log('ERROR', 'message_invalid', {
      messageId: parsed.messageId,
      reason: parsed.reason,
      keys: parsed.incidentKeys ?? [],
    });
    return 'ack';
  }

  try {
    if (parsed.kind === 'heartbeat') {
      const { duplicate } = await deps.repository.recordHeartbeat(parsed.messageId, parsed.occurredAt);
      // `heartbeat_recorded` alimente la métrique sre_agent_heartbeat (alerte si absente pendant 13 h)
      deps.logger.log('INFO', duplicate ? 'message_duplicate' : 'heartbeat_recorded', {
        messageId: parsed.messageId,
      });
      return 'ack';
    }

    const { alert } = parsed;
    deps.logger.log('INFO', 'alert_received', {
      messageId: parsed.messageId,
      state: alert.state,
      project: alert.project,
      policy: alert.policyName,
      resourceType: alert.resourceType,
    });

    if (!alert.project || !deps.monitoredProjects.includes(alert.project)) {
      deps.logger.log('ERROR', 'alert_ignored_project', { messageId: parsed.messageId, project: alert.project });
      return 'ack';
    }

    const result = await deps.repository.recordAlert(alert, parsed.messageId, now);
    if (result.duplicate) {
      deps.logger.log('INFO', 'message_duplicate', { messageId: parsed.messageId });
      return 'ack';
    }

    const killSwitch = await deps.repository.readKillSwitch();
    deps.logger.log('INFO', 'incident_recorded', {
      incidentId: result.incidentId,
      transition: result.transition,
      decision: 'observation_only',
      killSwitch: killSwitch.enabled,
    });

    // Lot 3 : diagnostic à l'ouverture ou à la réouverture seulement. Un échec n'empêche jamais l'accusé :
    // l'incident est déjà enregistré, rejouer le message ne servirait à rien.
    if (deps.diagnoser && (result.transition === 'opened' || result.transition === 'reopened')) {
      try {
        await deps.diagnoser.diagnose(result.record);
      } catch (error) {
        deps.logger.log('ERROR', 'diagnosis_failed', {
          incidentId: result.incidentId,
          error: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
        });
      }
    }
    return 'ack';
  } catch (error) {
    deps.logger.log('ERROR', 'registry_unavailable', {
      messageId: parsed.messageId,
      error: error instanceof Error ? error.message : 'unknown',
    });
    return 'retry';
  }
}
