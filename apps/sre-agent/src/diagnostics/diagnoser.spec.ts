import { applyAlert } from '../incidents/incident.js';
import { InMemoryIncidentRepository } from '../incidents/repository.js';
import type { NormalizedAlert } from '../ingestion/event-parser.js';
import { DEFAULT_TARGETS } from '../llm/catalogue.js';
import { MemoryLogger } from '../observability/logger.js';
import { fakeCollectors, FakeModel, okResponse, proposalText, testDecider } from '../testing/fakes.js';
import { Diagnoser, type DiagnoserOptions } from './diagnoser.js';

const now = () => new Date('2026-12-19T10:06:00Z');
const options: DiagnoserOptions = {
  env: 'dev',
  appRegion: 'europe-west9',
  targets: DEFAULT_TARGETS,
  budgetMs: 5_000,
  dailyMaxCalls: 10,
  dailyMaxTokens: 100_000,
  lookbackMinutes: 60,
};
const alert: NormalizedAlert = {
  sourceIncidentId: '0.abc',
  state: 'FIRING',
  project: 'kitchn-dev-515310',
  policyName: 'API : erreurs serveur (dev)',
  conditionName: 'Taux de 5xx',
  severity: 'Critical',
  summary: 'Taux de 5xx au-dessus de 5 %',
  resourceType: 'cloud_run_revision',
  resourceLabels: { service_name: 'my-api', location: 'europe-west9' },
  documentation: 'Erreurs serveur de l\u2019API.',
  occurredAt: new Date('2026-12-19T10:05:00Z'),
};

function setup(model: FakeModel | null, collectors = fakeCollectors(), opts: Partial<DiagnoserOptions> = {}) {
  const repository = new InMemoryIncidentRepository();
  const { record } = applyAlert(null, alert, now());
  repository.incidents.set(record.id, record);
  const logger = new MemoryLogger();
  const diagnoser = new Diagnoser(model, collectors, repository, logger, { ...options, ...opts }, testDecider(repository, logger, now), now);
  return { repository, logger, diagnoser, record };
}

describe('Diagnoser', () => {
  it('enregistre la proposition du modèle, sans l\u2019exécuter', async () => {
    const model = new FakeModel([okResponse()]);
    const { diagnoser, repository, record } = setup(model);
    expect(await diagnoser.diagnose(record)).toBe('done');
    expect(repository.diagnoses[0]).toMatchObject({
      status: 'done',
      // Interrupteur activé (valeur posée par Terraform) : refus, avec ce que les règles auraient décidé
      decision: { outcome: 'refused', rule: 'kill_switch', simulated: { outcome: 'needs_approval' }, actionId: null },
      proposal: { action: 'rollback_cloud_run', target: 'my-api' },
      usage: { totalTokens: 1000 },
    });
    expect(repository.incidents.get(record.id)?.diagnosisStatus).toBe('done');
    expect(repository.usage.get('2026-12-19')).toEqual({ calls: 1, tokens: 1000 });
  });

  it('n\u2019envoie au modèle aucune ligne de journal d\u2019application ni réponse brute', async () => {
    const model = new FakeModel([okResponse()]);
    const { diagnoser, record } = setup(model);
    await diagnoser.diagnose(record);
    const sent = JSON.stringify(model.contexts[0]);
    expect(sent).toContain('/v1/requests/:id');
    expect(sent).not.toContain('textPayload');
    expect(sent).not.toContain('jsonPayload');
    expect(sent).not.toContain('kitchn-dev-515310:');
  });

  it('n\u2019appelle pas le modèle si une donnée personnelle subsiste', async () => {
    const model = new FakeModel([okResponse()]);
    const collectors = fakeCollectors({
      logs: () => Promise.resolve({ requests: [], system: [{ at: '', text: 'Erreur pour jean@exemple.fr' }] }),
    });
    const { diagnoser, record, repository } = setup(model, collectors);
    expect(await diagnoser.diagnose(record)).toBe('skipped_pii');
    expect(model.contexts).toHaveLength(0);
    expect(repository.diagnoses[0]?.reason).toBe('pattern_email');
  });

  it('respecte le plafond du jour', async () => {
    const model = new FakeModel([okResponse()]);
    const { diagnoser, record } = setup(model, fakeCollectors(), { dailyMaxCalls: 0 });
    expect(await diagnoser.diagnose(record)).toBe('skipped_budget');
    expect(model.contexts).toHaveLength(0);
  });

  it('est désactivé sans modèle configuré', async () => {
    const { diagnoser, record } = setup(null);
    expect(await diagnoser.diagnose(record)).toBe('skipped_disabled');
  });

  it('refait une tentative au plus, puis marque la sortie invalide', async () => {
    const model = new FakeModel([okResponse('pas du json'), okResponse(proposalText({ target: 'base-de-prod' }))]);
    const { diagnoser, record, repository } = setup(model);
    expect(await diagnoser.diagnose(record)).toBe('invalid_output');
    expect(model.contexts).toHaveLength(2);
    expect(repository.diagnoses[0]).toMatchObject({
      proposal: null,
      reason: 'invalid_target_not_allowed',
      decision: { outcome: 'no_action', reason: 'invalid_output' },
    });
  });

  it('se rattrape à la deuxième tentative', async () => {
    const model = new FakeModel([new Error('503'), okResponse()]);
    const { diagnoser, record } = setup(model);
    expect(await diagnoser.diagnose(record)).toBe('done');
  });

  it('diagnostique avec un contexte partiel si une source ne répond pas', async () => {
    const model = new FakeModel([okResponse(proposalText({ action: 'escalate', target: null, parameters: {} }))]);
    const collectors = fakeCollectors({ requestCounts: () => Promise.reject(new Error('403')) });
    const { diagnoser, record, repository } = setup(model, collectors);
    expect(await diagnoser.diagnose(record)).toBe('done');
    expect(repository.diagnoses[0]?.contextGaps).toEqual(['monitoring']);
  });

  it('s\u2019arrête au délai : diagnostic indisponible', async () => {
    const slow = {
      name: 'lent',
      generate: (_: unknown, signal: AbortSignal) =>
        new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
    };
    const repository = new InMemoryIncidentRepository();
    const { record } = applyAlert(null, alert, now());
    repository.incidents.set(record.id, record);
    const logger = new MemoryLogger();
    const diagnoser = new Diagnoser(slow, fakeCollectors(), repository, logger, { ...options, budgetMs: 5_000 }, testDecider(repository, logger, now), now);
    // budget minimal accepté (5 s), AbortSignal.timeout ne se simule pas
    expect(await diagnoser.diagnose(record)).toBe('unavailable');
    expect(repository.diagnoses[0]?.reason).toBe('timeout');
  }, 10_000);
});
