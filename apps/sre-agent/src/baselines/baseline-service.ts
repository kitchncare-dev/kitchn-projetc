import type { Collectors } from '../diagnostics/collectors.js';
import type { BaselineRepository, MaintenanceRepository } from '../incidents/repository.js';
import type { Logger } from '../observability/logger.js';
import { driftFromBaseline, settingsOf, type CloudRunBaseline } from './baseline.js';

// Capture de la dernière configuration validée des services Cloud Run (runbook restore_cloud_run_config).
// La référence est l'état observé du service, jamais une valeur proposée par le modèle :
//   - capture du propriétaire (/valider sur Telegram) : elle fait foi et remplace la précédente ;
//   - capture automatique (battement, toutes les 6 h) : seulement hors maintenance et sans incident en cours
//     depuis 24 h. Elle ne remplace jamais une référence du propriétaire par une configuration différente :
//     elle se contente de la reconfirmer (date) quand le service y est toujours conforme.

export interface CaptureReport {
  captured: string[];
  /** Service → raison (lecture impossible, configuration incomplète, écart avec la référence du propriétaire). */
  skipped: Record<string, string>;
  /** Raison pour laquelle rien n'a été tenté (maintenance, incident en cours). */
  notAttempted?: string;
}

export interface BaselineServiceDeps {
  repository: BaselineRepository & MaintenanceRepository;
  collectors: Pick<Collectors, 'cloudRunConfig'>;
  logger: Logger;
  /** Projet et région de l'application (services surveillés). */
  project: string;
  region: string;
  /** Services Cloud Run modifiables (allowlist de la configuration). */
  services: readonly string[];
  /** Délai de lecture d'un service. */
  timeoutMs?: number;
}

const DAY_MS = 24 * 60 * 60_000;

export class BaselineService {
  constructor(private readonly deps: BaselineServiceDeps) {}

  /** Capture du propriétaire : sans condition d'incident (il a vérifié lui-même), mais jamais en maintenance. */
  async captureByOwner(now: Date): Promise<CaptureReport> {
    const maintenance = await this.deps.repository.readMaintenance();
    if (maintenance !== false) return this.notAttempted('owner', maintenance === null ? 'maintenance_unreadable' : 'maintenance');
    return this.capture('owner', now);
  }

  async captureAuto(now: Date): Promise<CaptureReport> {
    const maintenance = await this.deps.repository.readMaintenance();
    if (maintenance !== false) return this.notAttempted('auto', maintenance === null ? 'maintenance_unreadable' : 'maintenance');
    if (await this.deps.repository.hasOpenIncident(new Date(now.getTime() - DAY_MS))) {
      return this.notAttempted('auto', 'incident_open');
    }
    return this.capture('auto', now);
  }

  private notAttempted(by: CloudRunBaseline['by'], reason: string): CaptureReport {
    this.deps.logger.log('INFO', 'baseline_not_captured', { by, reason });
    return { captured: [], skipped: {}, notAttempted: reason };
  }

  private async capture(by: CloudRunBaseline['by'], now: Date): Promise<CaptureReport> {
    const report: CaptureReport = { captured: [], skipped: {} };
    for (const service of this.deps.services) {
      try {
        const config = await this.deps.collectors.cloudRunConfig(
          { project: this.deps.project, location: this.deps.region, service },
          AbortSignal.timeout(this.deps.timeoutMs ?? 10_000),
        );
        const settings = settingsOf(config);
        if (!settings) {
          report.skipped[service] = 'config_incomplete';
          continue;
        }
        const previous = by === 'auto' ? await this.deps.repository.readBaseline(service) : null;
        if (previous?.by === 'owner') {
          if (driftFromBaseline(settings, previous).length > 0) {
            report.skipped[service] = 'differs_from_owner_baseline';
            continue;
          }
          // Conforme à la référence du propriétaire : on la reconfirme, elle reste celle du propriétaire
          await this.deps.repository.saveBaseline({ ...previous, capturedAt: now });
          report.captured.push(service);
          continue;
        }
        await this.deps.repository.saveBaseline({ service, ...settings, capturedAt: now, by });
        report.captured.push(service);
      } catch (error) {
        report.skipped[service] = error instanceof Error ? error.message.slice(0, 120) : 'error';
      }
    }
    this.deps.logger.log(Object.keys(report.skipped).length > 0 ? 'WARNING' : 'INFO', 'baseline_captured', {
      by,
      captured: report.captured,
      skipped: Object.entries(report.skipped).map(([service, reason]) => `${service}:${reason}`),
    });
    return report;
  }
}
