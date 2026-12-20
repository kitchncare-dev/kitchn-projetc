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
  /**
   * Niveau d'autonomie du service (ADR 0022, deuxième niveau de l'interrupteur). Seulement L1 tant que les
   * workflows d'exécution (lot 5) et l'approbation sur Telegram n'existent pas : le moteur de règles (lot 4)
   * enregistre alors ce qu'il aurait décidé, sans rien réserver.
   */
  autonomyLevel: z.literal('L1'),
  /** Dossier des règles versionnées (policies/*.yaml). Par défaut : celui de l'image. */
  policyDir: z.string().min(1).optional(),
  /** Projets de l'application surveillés : une alerte d'un autre projet est ignorée. */
  monitoredProjects: z.array(z.string().min(1)).min(1),
  /** Région des services Cloud Run surveillés (application). */
  appRegion: z.string().min(1),
  /** Ressources que le modèle peut désigner (ADR 0020, liste des cibles). */
  cloudRunServices: z.array(z.string().min(1)),
  cloudSqlInstances: z.array(z.string().min(1)),
  llm: z.object({
    /**
     * Modèle Gemini sur Vertex AI (ADR 0019). VIDE = diagnostic désactivé : l'incident est enregistré sans appel
     * au modèle. Aucun identifiant n'est écrit dans le code : il est choisi par le propriétaire (Terraform).
     */
    model: z.string().regex(/^[a-z0-9][a-z0-9.@-]{0,80}$/).nullable(),
    location: z.string().min(1),
    maxOutputTokens: z.coerce.number().int().min(256).max(8192),
    dailyMaxCalls: z.coerce.number().int().min(0).max(1000),
    dailyMaxTokens: z.coerce.number().int().min(0).max(10_000_000),
    budgetMs: z.coerce.number().int().min(5_000).max(100_000),
  }),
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
    policyDir: env.POLICY_DIR?.trim() ? env.POLICY_DIR.trim() : undefined,
    monitoredProjects: list(env.MONITORED_PROJECTS),
    appRegion: env.APP_REGION ?? 'europe-west9',
    cloudRunServices: env.CLOUD_RUN_SERVICES === undefined ? ['my-api', 'my-web-app'] : list(env.CLOUD_RUN_SERVICES),
    cloudSqlInstances: list(env.CLOUD_SQL_INSTANCES),
    llm: {
      model: env.LLM_MODEL?.trim() ? env.LLM_MODEL.trim() : null,
      location: env.LLM_LOCATION ?? 'europe-west1',
      maxOutputTokens: env.LLM_MAX_OUTPUT_TOKENS ?? 2048,
      dailyMaxCalls: env.LLM_DAILY_MAX_CALLS ?? 40,
      dailyMaxTokens: env.LLM_DAILY_MAX_TOKENS ?? 400_000,
      budgetMs: env.DIAGNOSIS_BUDGET_MS ?? 45_000,
    },
  });
}

function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}
