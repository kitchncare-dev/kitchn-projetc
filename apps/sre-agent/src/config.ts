import { z } from 'zod';

// Configuration du service (variables posées par Terraform, infra/modules/sre-agent/run.tf).
// Toute valeur manquante ou invalide arrête le démarrage : mieux vaut un service qui ne démarre pas (et une
// alerte de surveillance) qu'un service qui accepte des messages sans pouvoir les vérifier.

const configSchema = z.object({
  env: z.enum(['dev', 'staging', 'prod']),
  projectId: z.string().min(1),
  port: z.coerce.number().int().positive().default(8080),
  /** Audience attendue dans le jeton OIDC des messages poussés par Pub/Sub. */
  pushAudience: z.string().min(1),
  /** Seul compte autorisé à pousser des messages (sre-pubsub-push-sa). */
  pushServiceAccount: z.email(),
  /** Lots 1 et 2 : seulement L1 (observation). Les niveaux L2 et L3 attendent l'acceptation des ADR 0020 à 0022. */
  autonomyLevel: z.literal('L1'),
  /** Projets de l'application surveillés : une alerte d'un autre projet est ignorée. */
  monitoredProjects: z.array(z.string().min(1)).min(1),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return configSchema.parse({
    env: env.SRE_ENV,
    projectId: env.GCP_PROJECT_ID,
    port: env.PORT ?? undefined,
    pushAudience: env.PUSH_AUDIENCE,
    pushServiceAccount: env.PUSH_SERVICE_ACCOUNT,
    autonomyLevel: env.AUTONOMY_LEVEL ?? 'L1',
    monitoredProjects: (env.MONITORED_PROJECTS ?? '')
      .split(',')
      .map((p) => p.trim())
      .filter((p) => p.length > 0),
  });
}
