import { z } from 'zod';

import { allowedTargets, DIAGNOSES, SEVERITIES, type ActionId, type TargetAllowlist } from './catalogue.js';

// Contrat de sortie du modèle (ADR 0019) : objet strict, tout champ inconnu est refusé ; paramètres stricts par
// action ; cible dans la liste autorisée. Une sortie qui ne passe pas = aucune action, escalade.
// `confidence` n'autorise jamais rien à elle seule (ADR 0021).

const common = {
  diagnosis: z.enum(DIAGNOSES),
  severity: z.enum(SEVERITIES),
  confidence: z.number().min(0).max(1),
  requires_approval: z.boolean(),
  reasoning_summary: z.string().min(1).max(600),
};

const noTarget = { target: z.null(), parameters: z.strictObject({}) };
const revision = z.string().regex(/^[a-z0-9-]{1,63}$/);

const outputSchema = z.discriminatedUnion('action', [
  z.strictObject({ ...common, action: z.literal('none'), ...noTarget }),
  z.strictObject({ ...common, action: z.literal('escalate'), ...noTarget }),
  z.strictObject({ ...common, action: z.literal('cloud_run_diagnostic'), target: z.string(), parameters: z.strictObject({}) }),
  z.strictObject({
    ...common,
    action: z.literal('rollback_cloud_run'),
    target: z.string(),
    parameters: z.strictObject({ revision }),
  }),
  z.strictObject({
    ...common,
    action: z.literal('scale_cloud_run'),
    target: z.string(),
    parameters: z
      .strictObject({
        min_instances: z.number().int().min(0).max(5).optional(),
        max_instances: z.number().int().min(1).max(10).optional(),
      })
      .refine((p) => p.min_instances !== undefined || p.max_instances !== undefined, 'aucun paramètre'),
  }),
  z.strictObject({ ...common, action: z.literal('restore_cloud_run_config'), target: z.string(), parameters: z.strictObject({}) }),
  z.strictObject({ ...common, action: z.literal('cloud_sql_diagnostic'), target: z.string(), parameters: z.strictObject({}) }),
  z.strictObject({
    ...common,
    action: z.literal('cloud_sql_scale'),
    target: z.string(),
    parameters: z.strictObject({ tier: z.string().regex(/^db-[a-z0-9-]{1,40}$/) }),
  }),
  z.strictObject({ ...common, action: z.literal('restart_cloud_run'), target: z.string(), parameters: z.strictObject({}) }),
  z.strictObject({
    ...common,
    action: z.literal('limit_cloud_run_instances'),
    target: z.string(),
    parameters: z.strictObject({ max_instances: z.number().int().min(1).max(10) }),
  }),
  z.strictObject({ ...common, action: z.literal('run_cloud_run_job'), target: z.string(), parameters: z.strictObject({}) }),
]);

export type ModelProposal = z.infer<typeof outputSchema>;

export type ValidationResult =
  | { valid: true; proposal: ModelProposal }
  | { valid: false; reason: string };

/** Valide la réponse texte du modèle. Ne lève jamais d'exception. */
export function validateProposal(
  text: string,
  targets: TargetAllowlist,
  knownRevisions: readonly string[],
): ValidationResult {
  let json: unknown;
  try {
    json = JSON.parse(text) as unknown;
  } catch {
    return { valid: false, reason: 'not_json' };
  }
  const parsed = outputSchema.safeParse(json);
  if (!parsed.success) return { valid: false, reason: 'schema' };
  const proposal = parsed.data;

  if (proposal.target !== null && !allowedTargets(proposal.action as ActionId, targets).includes(proposal.target)) {
    return { valid: false, reason: 'target_not_allowed' };
  }
  if (proposal.action === 'rollback_cloud_run' && !knownRevisions.includes(proposal.parameters.revision)) {
    return { valid: false, reason: 'unknown_revision' };
  }
  // Le changement de palier Cloud SQL exige toujours un humain, quoi qu'en dise le modèle
  if (proposal.action === 'cloud_sql_scale' && !proposal.requires_approval) {
    return { valid: true, proposal: { ...proposal, requires_approval: true } };
  }
  return { valid: true, proposal };
}
