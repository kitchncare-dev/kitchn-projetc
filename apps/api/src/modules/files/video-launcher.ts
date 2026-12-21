import { Logger } from '@nestjs/common';
import { GoogleAuth } from 'google-auth-library';

/**
 * Lancement du job de conversion my-api-video (ADR 0026). Une exécution prend elle-même les vidéos en attente :
 * le lancement ne porte aucun argument et peut être répété sans risque (exécutions simultanées sans conflit).
 */
export abstract class VideoLauncher {
  /** Demande une exécution du job ; une erreur est journalisée, jamais renvoyée (le balayage relancera). */
  abstract launch(reason: string): Promise<boolean>;
}

/** Hors de Cloud Run (local, tests, CI) : rien n'est lancé ; les tests appellent la conversion directement. */
export class NoopVideoLauncher extends VideoLauncher {
  launch(): Promise<boolean> {
    return Promise.resolve(false);
  }
}

/** API Cloud Run (jobs.run), avec l'identité du compte de service ; droit `roles/run.jobsExecutor` sur ce job seul. */
export class CloudRunVideoLauncher extends VideoLauncher {
  private readonly logger = new Logger(CloudRunVideoLauncher.name);

  constructor(
    private readonly job: string,
    private readonly auth: GoogleAuth = new GoogleAuth({
      scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    }),
  ) {
    super();
  }

  async launch(reason: string): Promise<boolean> {
    try {
      const client = await this.auth.getClient();
      await client.request({
        url: `https://run.googleapis.com/v2/${this.job}:run`,
        method: 'POST',
        data: {},
      });
      this.logger.log(`video_job_launched reason=${reason}`);
      return true;
    } catch (error) {
      this.logger.error(
        `video_job_launch_failed reason=${reason} : ${error instanceof Error ? error.message : 'erreur'}`,
      );
      return false;
    }
  }
}
