import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse } from 'yaml';
import { z } from 'zod';

import { componentsSchema, type ComponentMap } from '../diagnostics/components.js';
import { DIAGNOSES, RUNBOOK_IDS, SEVERITIES, type RunbookId } from '../llm/catalogue.js';

// Règles versionnées (ADR 0021) : policies/actions.yaml, permissions.yaml, thresholds.yaml, et components.yaml
// (composants lus pour le diagnostic, lot 3 bis).
// Lues et validées au démarrage : un fichier absent ou invalide arrête le service (mieux vaut aucune décision
// qu'une décision prise sur des règles mal lues). L'empreinte du contenu est enregistrée avec chaque décision.

export const AUTONOMY_LEVELS = ['L1', 'L2', 'L3'] as const;
export type AutonomyLevel = (typeof AUTONOMY_LEVELS)[number];

export function levelRank(level: AutonomyLevel): number {
  return AUTONOMY_LEVELS.indexOf(level);
}

export function lowestLevel(...levels: AutonomyLevel[]): AutonomyLevel {
  return levels.reduce((low, l) => (levelRank(l) < levelRank(low) ? l : low), 'L3');
}

const level = z.enum(AUTONOMY_LEVELS);
const resourceName = z.string().regex(/^[a-z][a-z0-9-]{0,62}$/);

const runbookSchema = z.strictObject({
  description: z.string().min(1),
  kind: z.enum(['read', 'change']),
  certified_level: level,
  requires_approval: z.boolean(),
  approval_targets: z.array(resourceName).default([]),
  diagnoses: z.array(z.enum(DIAGNOSES)).min(1),
  severities: z.array(z.enum(SEVERITIES)).min(1),
  min_confidence: z.number().min(0).max(1),
});

const actionsSchema = z.strictObject({
  runbooks: z.record(z.enum(RUNBOOK_IDS), runbookSchema),
});

const permissionsSchema = z.strictObject({
  environments: z.record(
    z.enum(['dev', 'staging', 'prod']),
    z.strictObject({
      autonomy_level: level,
      runbooks: z.partialRecord(z.enum(RUNBOOK_IDS), z.array(resourceName)),
    }),
  ),
});

const positiveInt = z.number().int().positive();

const thresholdsSchema = z.strictObject({
  limits: z.strictObject({
    max_actions_per_target_per_hour: positiveInt,
    max_actions_per_day: positiveInt,
    cooldown_minutes: z.partialRecord(z.enum(RUNBOOK_IDS), z.number().int().min(0)),
    action_lock_minutes: positiveInt,
  }),
  scale_cloud_run: z.strictObject({
    max_min_instances: z.number().int().min(0).max(5),
    max_max_instances: z.number().int().min(1).max(10),
  }),
  cloud_sql_scale: z.strictObject({
    tiers: z.array(z.string().regex(/^db-[a-z0-9-]{1,40}$/)).min(1),
    max_steps_up: positiveInt,
  }),
  rollback_cloud_run: z.strictObject({
    regression_window_minutes: positiveInt,
    min_healthy_minutes: positiveInt,
  }),
  limit_cloud_run_instances: z.strictObject({
    lowest_max_instances: positiveInt,
  }),
  circuit_breaker: z.strictObject({
    max_failures: positiveInt,
    window_minutes: positiveInt,
  }),
  restore_cloud_run_config: z.strictObject({
    max_baseline_age_days: positiveInt,
    max_min_instances: z.number().int().min(0),
  }),
  approval: z.strictObject({
    ttl_minutes: positiveInt,
  }),
  verification: z
    .strictObject({
      settle_minutes: positiveInt,
      stabilisation_minutes: positiveInt,
      deadline_minutes: positiveInt,
      max_error_ratio: z.number().gt(0).max(0.5),
      min_requests: positiveInt,
    })
    .refine((v) => v.settle_minutes + v.stabilisation_minutes < v.deadline_minutes, {
      message: 'settle_minutes + stabilisation_minutes doit rester sous deadline_minutes',
    }),
});

export type RunbookPolicy = z.infer<typeof runbookSchema>;
export type Thresholds = z.infer<typeof thresholdsSchema>;
export type PolicyEnvironment = 'dev' | 'staging' | 'prod';

export interface PolicySet {
  /** Empreinte SHA-256 (12 caractères) du contenu des quatre fichiers. */
  version: string;
  runbooks: Partial<Record<RunbookId, RunbookPolicy>>;
  environments: Partial<
    Record<PolicyEnvironment, { autonomy_level: AutonomyLevel; runbooks: Partial<Record<RunbookId, string[]>> }>
  >;
  thresholds: Thresholds;
  /** Composants de l'application et rattachement des alertes (components.yaml). */
  components: ComponentMap;
  /** Contenu brut des fichiers, enregistré une fois par version (collection policies). */
  sources: Record<string, string>;
}

export interface PolicySources {
  actions: string;
  permissions: string;
  thresholds: string;
  components: string;
}

/** Valide le contenu des quatre fichiers. Lève une erreur explicite au moindre écart. */
export function parsePolicies(sources: PolicySources): PolicySet {
  const actions = actionsSchema.parse(parse(sources.actions));
  const permissions = permissionsSchema.parse(parse(sources.permissions));
  const thresholds = thresholdsSchema.parse(parse(sources.thresholds));
  const components = componentsSchema.parse(parse(sources.components));

  // Toute cible d'un runbook doit désigner un runbook du catalogue, et tout palier une valeur unique
  for (const [env, def] of Object.entries(permissions.environments)) {
    for (const id of Object.keys(def.runbooks)) {
      if (!(id in actions.runbooks)) throw new Error(`permissions.${env}: runbook ${id} absent du catalogue`);
    }
  }
  if (new Set(thresholds.cloud_sql_scale.tiers).size !== thresholds.cloud_sql_scale.tiers.length) {
    throw new Error('thresholds.cloud_sql_scale.tiers: palier en double');
  }

  const version = createHash('sha256')
    .update(sources.actions)
    .update('\u0000')
    .update(sources.permissions)
    .update('\u0000')
    .update(sources.thresholds)
    .update('\u0000')
    .update(sources.components)
    .digest('hex')
    .slice(0, 12);
  return {
    version,
    runbooks: actions.runbooks,
    environments: permissions.environments,
    thresholds,
    components,
    sources: {
      actions: sources.actions,
      permissions: sources.permissions,
      thresholds: sources.thresholds,
      components: sources.components,
    },
  };
}

export function loadPolicies(dir: string): PolicySet {
  const read = (name: string) => readFileSync(join(dir, name), 'utf8');
  return parsePolicies({
    actions: read('actions.yaml'),
    permissions: read('permissions.yaml'),
    thresholds: read('thresholds.yaml'),
    components: read('components.yaml'),
  });
}
