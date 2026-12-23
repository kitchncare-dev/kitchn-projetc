import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { FileScanner } from './file-scanner.js';

const BATCH = 20;
/** Échecs de suite avant d'arrêter : le service est sans doute indisponible, inutile de l'appeler pour chacun. */
const MAX_CONSECUTIVE_FAILURES = 2;
/** Durée au plus d'une exécution ; la suite est reprise au balayage suivant. */
const RUN_BUDGET_MS = 10 * 60_000;
/** Au-delà, une alerte part : le fichier est caché à son destinataire depuis trop longtemps. */
const LATE_AFTER_S = 60 * 60;

export interface InfectedFile {
  fileId: string;
  signature: string;
  organizationId: string;
  originalName: string;
  uploader: { id: string; email: string; firstName: string };
}

export interface FileScanReport {
  clean: number;
  infected: InfectedFile[];
  failed: number;
}

interface Pending {
  file_id: string;
  storage_key: string;
  waiting_seconds: number;
}

interface Marked {
  organization_id: string;
  original_name: string;
  user_id: string;
  email: string;
  first_name: string;
}

/**
 * Analyse des fichiers en attente (ADR 0028), dans le worker : au dépôt d'un fichier et toutes les 5 minutes.
 * Sans verdict, un fichier reste en attente : il n'est jamais déclaré sain par défaut.
 */
@Injectable()
export class FileScanService {
  private readonly logger = new Logger(FileScanService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scanner: FileScanner,
  ) {}

  /** `onInfected` est appelé pour chaque fichier infecté, dès son verdict. */
  async run(
    onInfected: (file: InfectedFile) => Promise<void>,
  ): Promise<FileScanReport> {
    const report: FileScanReport = { clean: 0, infected: [], failed: 0 };
    const started = Date.now();
    const seen = new Set<string>();
    let late = 0;
    let consecutiveFailures = 0;
    run: while (true) {
      const pending = await this.prisma.client.$queryRaw<Pending[]>`
        SELECT * FROM app.files_to_scan(${BATCH}::integer)`;
      const todo = pending.filter((file) => !seen.has(file.file_id));
      if (todo.length === 0) break;
      for (const file of todo) {
        if (Date.now() - started > RUN_BUDGET_MS) break run;
        seen.add(file.file_id);
        try {
          const verdict = await this.scanner.scan(file.storage_key);
          const infected = verdict.status === 'INFECTED';
          const [marked] = await this.prisma.client.$queryRaw<Marked[]>`
            SELECT * FROM app.file_scan_result(${file.file_id}::uuid, ${infected}::boolean)`;
          consecutiveFailures = 0;
          if (!marked) continue;
          if (!infected) {
            report.clean += 1;
            continue;
          }
          const found: InfectedFile = {
            fileId: file.file_id,
            signature: verdict.signature,
            organizationId: marked.organization_id,
            originalName: marked.original_name,
            uploader: {
              id: marked.user_id,
              email: marked.email,
              firstName: marked.first_name,
            },
          };
          report.infected.push(found);
          this.logger.error(
            `file_infected file=${found.fileId} signature=${found.signature}`,
          );
          // Le verdict est enregistré : une alerte en échec ne remet pas le fichier en attente
          await onInfected(found).catch((error: unknown) =>
            this.logger.error(
              `file_infected_alert_failed file=${found.fileId} : ${error instanceof Error ? error.message : 'erreur'}`,
            ),
          );
        } catch (error) {
          report.failed += 1;
          consecutiveFailures += 1;
          if (file.waiting_seconds > LATE_AFTER_S) late += 1;
          this.logger.warn(
            `file_scan_failed file=${file.file_id} : ${error instanceof Error ? error.message : 'erreur'}`,
          );
          await this.prisma.client.$queryRaw`
            SELECT app.file_scan_postponed(${file.file_id}::uuid)::text`;
          if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) break run;
        }
      }
    }
    if (late > 0)
      this.logger.error(
        `file_scan_late count=${late} : fichiers sans analyse depuis plus d'une heure`,
      );
    if (report.clean + report.infected.length + report.failed > 0)
      this.logger.log(
        `file_scan clean=${report.clean} infected=${report.infected.length} failed=${report.failed}`,
      );
    return report;
  }
}
