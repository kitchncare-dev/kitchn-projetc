import type { Logger } from '@nestjs/common';
import type {
  JobSchedulerTemplateOptions,
  Queue,
  RepeatOptions,
  Worker,
} from 'bullmq';

/** Planification d'une tâche périodique (BullMQ « job scheduler »). */
export interface SchedulerSpec {
  id: string;
  repeat: Omit<RepeatOptions, 'key'>;
  opts?: JobSchedulerTemplateOptions;
}

/** Vérification des planifications : toutes les 5 minutes (ADR 0024). */
export const SCHEDULER_CHECK_EVERY_MS = 5 * 60_000;

type SchedulerQueue = Pick<
  Queue,
  'name' | 'upsertJobScheduler' | 'getJobScheduler'
>;

/**
 * Planifications qui se réparent seules (ADR 0024, couche 1a).
 *
 * Les planifications vivent dans Redis. Si Redis repart vide (panne, maintenance du niveau BASIC), elles
 * disparaissent alors que le worker tourne toujours : plus aucun balayage, sans erreur. Le gardien :
 * - les crée (ou les met à jour) au démarrage ;
 * - puis, toutes les 5 minutes, recrée **seulement celles qui manquent** (un FLUSHALL ne coupe pas la
 *   connexion : seule une vérification périodique le voit).
 *   Une planification présente n'est jamais réécrite : son prochain passage ne bouge pas (relance des
 *   techniciens toutes les 3 h, par exemple).
 */
export class SchedulerGuard {
  private timer?: NodeJS.Timeout;
  private checking = false;

  constructor(
    private readonly queue: SchedulerQueue,
    private readonly specs: readonly SchedulerSpec[],
    private readonly logger: Pick<Logger, 'log' | 'warn' | 'error'>,
    private readonly everyMs = SCHEDULER_CHECK_EVERY_MS,
  ) {}

  /** Création au démarrage, puis surveillance. */
  async start(): Promise<void> {
    for (const spec of this.specs) await this.upsert(spec);
    this.timer = setInterval(() => void this.restoreMissing(), this.everyMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** Recrée les planifications absentes ; renvoie leurs identifiants. Ne lève jamais d'erreur. */
  async restoreMissing(): Promise<string[]> {
    if (this.checking) return [];
    this.checking = true;
    const restored: string[] = [];
    try {
      for (const spec of this.specs) {
        if (await this.queue.getJobScheduler(spec.id)) continue;
        await this.upsert(spec);
        restored.push(spec.id);
        // Texte fixe : repérable dans les journaux (métrique possible plus tard)
        this.logger.warn(
          `scheduler_restored queue=${this.queue.name} job=${spec.id}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Vérification des planifications de « ${this.queue.name} » impossible : ${error instanceof Error ? error.message : 'erreur'}`,
      );
    } finally {
      this.checking = false;
    }
    return restored;
  }

  private async upsert(spec: SchedulerSpec): Promise<void> {
    await this.queue.upsertJobScheduler(spec.id, spec.repeat, {
      name: spec.id,
      opts: spec.opts,
    });
  }
}

/**
 * Battement des balayages (ADR 0024, couche 1b) : une ligne `sweep_completed` par tâche périodique réussie.
 * Une métrique tirée des journaux (infra/modules/observability) alerte si un balayage d'une minute disparaît.
 */
export function attachSweepHeartbeat(
  worker: Pick<Worker, 'on'>,
  queueName: string,
  logger: Pick<Logger, 'log'>,
): void {
  worker.on('completed', (job) =>
    logger.log(`sweep_completed queue=${queueName} job=${job.name}`),
  );
}
