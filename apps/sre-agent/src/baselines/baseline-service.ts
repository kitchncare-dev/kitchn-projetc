import type { Collectors } from '../diagnostics/collectors.js';
import type { ActionRepository, BaselineRepository, MaintenanceRepository } from '../incidents/repository.js';
import type { Logger } from '../observability/logger.js';
import { driftFromBaseline, settingsOf, type CloudRunBaseline, type ServiceSettings } from './baseline.js';

// Capture de la dernière configuration validée des services Cloud Run (runbook restore_cloud_run_config).
// La référence est l'état observé du service, jamais une valeur proposée par le modèle :
//   - capture du propriétaire (/valider sur Telegram) : la seule qui fixe une NOUVELLE configuration ;
//   - capture automatique (battement, toutes les 6 h), hors maintenance : elle ne remplace JAMAIS une référence
//     existante par une configuration différente (une panne qui dure ne devient pas la référence) ; elle la
//     reconfirme (date) quand le service y est conforme. Sans référence, elle en crée une seulement si aucun
//     incident n'est en cours.

export interface CaptureReport {
  captured: string[];
  /** Réglages enregistrés (nouvelle référence), pour le compte rendu de /valider. */
  saved: Record<string, ServiceSettings>;
  /** Service → raison (lecture impossible, configuration incomplète, écart avec la référence du propriétaire). */
  skipped: Record<string, string>;
  /** Raison pour laquelle rien n'a été tenté (maintenance, incident en cours). */
  notAttempted?: string;
}

export interface BaselineServiceDeps {
  repository: BaselineRepository & MaintenanceRepository & Pick<ActionRepository, 'actionsByStatus'>;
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
    // Une action en cours ou pas encore vérifiée : sa configuration n'est pas prouvée, elle ne devient pas la référence
    if ((await this.deps.repository.actionsByStatus(['running', 'verifying'])).length > 0) {
      return this.notAttempted('auto', 'action_in_verification');
    }
    return this.capture('auto', now);
  }

  private notAttempted(by: CloudRunBaseline['by'], reason: string): CaptureReport {
    this.deps.logger.log('INFO', 'baseline_not_captured', { by, reason });
    return { captured: [], saved: {}, skipped: {}, notAttempted: reason };
  }

  private async capture(by: CloudRunBaseline['by'], now: Date): Promise<CaptureReport> {
    const report: CaptureReport = { captured: [], saved: {}, skipped: {} };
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
        if (by === 'auto') {
          const previous = await this.deps.repository.readBaseline(service);
          if (previous) {
            if (driftFromBaseline(settings, previous).length > 0) {
              report.skipped[service] = 'differs_from_baseline';
              continue;
            }
            // Conforme : la référence est reconfirmée, avec son auteur d'origine
            await this.deps.repository.saveBaseline({ ...previous, capturedAt: now });
            report.captured.push(service);
            continue;
          }
          if (await this.deps.repository.hasOpenIncident()) {
            report.skipped[service] = 'incident_open';
            continue;
          }
        }
        await this.deps.repository.saveBaseline({ service, ...settings, capturedAt: now, by });
        report.captured.push(service);
        report.saved[service] = settings;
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
