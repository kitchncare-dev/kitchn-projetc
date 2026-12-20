import { DEFAULT_TARGETS } from './catalogue.js';
import { validateProposal } from './schemas.js';

const targets = { ...DEFAULT_TARGETS, cloudSqlInstances: ['db-dev'] };
const base = {
  diagnosis: 'deployment_regression',
  severity: 'critical',
  confidence: 0.9,
  requires_approval: false,
  reasoning_summary: 'Hausse des 5xx juste après la révision 00043.',
};
const check = (o: object, revisions: string[] = ['my-api-00042-abc']) =>
  validateProposal(JSON.stringify(o), targets, revisions);

describe('validateProposal', () => {
  it('accepte une proposition conforme', () => {
    const r = check({ ...base, action: 'rollback_cloud_run', target: 'my-api', parameters: { revision: 'my-api-00042-abc' } });
    expect(r.valid).toBe(true);
  });

  it('refuse un texte qui n\u2019est pas du JSON', () => {
    expect(validateProposal('Voici mon analyse : …', targets, [])).toEqual({ valid: false, reason: 'not_json' });
  });

  it('refuse un champ inconnu, une action hors catalogue ou un diagnostic hors liste', () => {
    expect(check({ ...base, action: 'escalate', target: null, parameters: {}, command: 'rm -rf /' }).valid).toBe(false);
    expect(check({ ...base, action: 'delete_database', target: 'db-dev', parameters: {} }).valid).toBe(false);
    expect(check({ ...base, action: 'feature_flag_disable', target: null, parameters: {} }).valid).toBe(false);
    expect(check({ ...base, diagnosis: 'aliens', action: 'none', target: null, parameters: {} }).valid).toBe(false);
  });

  it('refuse une cible hors liste, le worker pour une action, une révision inconnue', () => {
    expect(check({ ...base, action: 'rollback_cloud_run', target: 'autre', parameters: { revision: 'my-api-00042-abc' } })).toEqual({
      valid: false,
      reason: 'target_not_allowed',
    });
    expect(check({ ...base, action: 'scale_cloud_run', target: 'my-api-worker', parameters: { max_instances: 4 } }).valid).toBe(false);
    expect(check({ ...base, action: 'cloud_run_diagnostic', target: 'my-api-worker', parameters: {} }).valid).toBe(true);
    expect(check({ ...base, action: 'rollback_cloud_run', target: 'my-api', parameters: { revision: 'my-api-00001-zzz' } })).toEqual({
      valid: false,
      reason: 'unknown_revision',
    });
  });

  it('refuse des paramètres hors bornes et la confiance hors de 0 à 1', () => {
    expect(check({ ...base, action: 'scale_cloud_run', target: 'my-api', parameters: { max_instances: 50 } }).valid).toBe(false);
    expect(check({ ...base, action: 'scale_cloud_run', target: 'my-api', parameters: {} }).valid).toBe(false);
    expect(check({ ...base, confidence: 1.5, action: 'none', target: null, parameters: {} }).valid).toBe(false);
  });

  it('impose l\u2019approbation humaine au changement de palier Cloud SQL', () => {
    const r = check({ ...base, action: 'cloud_sql_scale', target: 'db-dev', parameters: { tier: 'db-g1-small' } });
    expect(r.valid && r.proposal.requires_approval).toBe(true);
  });
});
