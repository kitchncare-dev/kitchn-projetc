import { applyAlert } from '../incidents/incident.js';
import { InMemoryIncidentRepository } from '../incidents/repository.js';
import type { NormalizedAlert } from '../ingestion/event-parser.js';
import { MemoryLogger } from '../observability/logger.js';
import { fakeCloudRunConfig, fakeCollectors, FakeModel, okResponse, proposalText, testDecider, testDiagnoserOptions } from '../testing/fakes.js';
import { DEFAULT_TARGETS } from '../llm/catalogue.js';
import { Decider } from '../policy/decider.js';
import { repoPolicies } from '../testing/fakes.js';
import { Diagnoser, type DiagnoserOptions, type DiagnosisContext } from './diagnoser.js';

const now = () => new Date('2026-12-19T10:06:00Z');
const options: DiagnoserOptions = testDiagnoserOptions();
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

function setup(
  model: FakeModel | null,
  collectors = fakeCollectors(),
  opts: Partial<DiagnoserOptions> = {},
  alertOverrides: Partial<NormalizedAlert> = {},
) {
  const repository = new InMemoryIncidentRepository();
  const { record } = applyAlert(null, { ...alert, ...alertOverrides }, now());
  repository.incidents.set(record.id, record);
  const logger = new MemoryLogger();
  const diagnoser = new Diagnoser(model, collectors, repository, logger, { ...options, ...opts }, testDecider(repository, logger, now), now);
  return { repository, logger, diagnoser, record };
}

describe('Diagnoser', () => {
  it('envoie le diagnostic, l\u2019action proposée et la décision sur Telegram', async () => {
    const sent: { text: string; approvalToken?: string }[] = [];
    const notifier = { notify: (n: { text: string; approvalToken?: string }) => (sent.push(n), Promise.resolve()) };
    const { diagnoser, record } = setup(new FakeModel([okResponse()]), fakeCollectors(), { notifier });
    await diagnoser.diagnose(record);
    expect(sent).toHaveLength(1);
    const text = sent[0]?.text ?? '';
    expect(text).toContain('API : erreurs serveur (dev)');
    expect(text).toContain('Diagnostic : régression après un déploiement');
    expect(text).toContain('Action proposée : retour à une révision précédente sur my-api');
    expect(text).toContain('Décision : refusée (kill_switch');
    expect(text).toContain('Sans le blocage : en attente de ton approbation');
    // Interrupteur activé : aucune approbation proposée
    expect(sent[0]?.approvalToken).toBeUndefined();
  });

  it('restauration : référence dans le contexte, paramètres de l\u2019action pris dans la référence, jamais du modèle', async () => {
    const restore = proposalText({
      diagnosis: 'configuration_error',
      action: 'restore_cloud_run_config',
      target: 'my-api',
      parameters: {},
    });
    const model = new FakeModel([okResponse(restore)]);
    const collectors = fakeCollectors({
      cloudRunConfig: () => Promise.resolve(fakeCloudRunConfig({ ingress: 'INGRESS_TRAFFIC_INTERNAL_ONLY' })),
    });
    const repository = new InMemoryIncidentRepository();
    repository.killSwitch = { enabled: false, reason: null };
    repository.baselines.set('my-api', {
      service: 'my-api',
      ingress: 'INGRESS_TRAFFIC_ALL',
      minInstances: 0,
      maxInstances: 3,
      capturedAt: new Date('2026-12-19T04:00:00Z'),
      by: 'auto',
    });
    const { record } = applyAlert(null, alert, now());
    repository.incidents.set(record.id, record);
    const logger = new MemoryLogger();
    const decider = new Decider(repoPolicies(), repository, logger, { env: 'dev', configLevel: 'L2', allowlist: DEFAULT_TARGETS }, now);
    const sent: string[] = [];
    const notifier = { notify: (n: { text: string }) => (sent.push(n.text), Promise.resolve()) };
    const diagnoser = new Diagnoser(model, collectors, repository, logger, { ...options, notifier }, decider, now);
    await diagnoser.diagnose(record);
    // Le propriétaire voit le changement exact avant d'approuver
    expect(sent[0]).toContain('Action proposée : retour à la dernière configuration validée sur my-api');
    expect(sent[0]).toContain('Changement : accès interne seulement → public');
    expect(sent[0]).toContain('(capture automatique)');

    const context = model.contexts[0] as DiagnosisContext;
    expect(context.components.find((c) => c.name === 'my-api')?.reference_config).toMatchObject({
      ingress: 'INGRESS_TRAFFIC_ALL',
      captured_by: 'auto',
    });
    expect(repository.diagnoses[0]?.decision).toMatchObject({ outcome: 'needs_approval', reason: 'runbook,level_L2' });
    expect(repository.actions.get(`${record.id}-restore_cloud_run_config`)?.parameters).toEqual({
      ingress: 'INGRESS_TRAFFIC_ALL',
      min_instances: 0,
      max_instances: 3,
    });
  });

  it('prévient aussi quand il n\u2019y a pas de diagnostic', async () => {
    const sent: string[] = [];
    const { diagnoser, record } = setup(null, fakeCollectors(), { notifier: { notify: (n) => (sent.push(n.text), Promise.resolve()) } });
    await diagnoser.diagnose(record);
    expect(sent[0]).toContain('Pas de diagnostic : diagnostic désactivé');
  });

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

  it('envoie la configuration en direct, les journaux et les erreurs masquées des composants, jamais de réponse brute', async () => {
    const model = new FakeModel([okResponse()]);
    const { diagnoser, record } = setup(model);
    await diagnoser.diagnose(record);
    const context = model.contexts[0] as DiagnosisContext;
    expect(context.window.hours).toBe(5);
    expect(context.components.map((c) => [c.id, c.role])).toEqual([
      ['my-api', 'alert'],
      ['database', 'dependency'],
      ['redis', 'dependency'],
    ]);
    expect(context.components[0]).toMatchObject({
      config: { ingress: 'INGRESS_TRAFFIC_ALL', serviceAccount: 'sa-api-runtime' },
      application_errors: [{ text: 'PrismaClientKnownRequestError P1001 for <email>', count: 12 }],
    });
    expect(context.components[1]).toMatchObject({ name: 'monapp-dev-db', config: { state: 'RUNNABLE' } });
    expect(context.components[2]).toMatchObject({ name: 'queues-dev', config: { state: 'READY' } });
    const sent = JSON.stringify(context);
    expect(sent).toContain('/v1/requests/:id');
    expect(sent).not.toContain('textPayload');
    expect(sent).not.toContain('jsonPayload');
    expect(sent).not.toContain('kitchn-dev-515310:');
  });

  it('rattache une alerte de disponibilité du front à my-web-app, avec my-api en dépendance', async () => {
    const model = new FakeModel([okResponse(proposalText({ action: 'escalate', target: null, parameters: {} }))]);
    const { diagnoser, record } = setup(model, fakeCollectors(), {}, {
      policyName: '[DEV] Front (/api/health) injoignable',
      resourceType: 'uptime_url',
      resourceLabels: { project_id: 'kitchn-dev-515310', host: 'my-web-app-300788231817.europe-west9.run.app' },
    });
    expect(await diagnoser.diagnose(record)).toBe('done');
    const context = model.contexts[0] as DiagnosisContext;
    expect(context.components.map((c) => [c.id, c.role])).toEqual([
      ['my-web-app', 'alert'],
      ['my-api', 'dependency'],
    ]);
    expect(context.components[0]?.application_errors).toHaveLength(1);
    // Dépendance : configuration et révisions seulement (le reste par les outils d'enquête)
    expect(context.components[1]?.application_errors).toBeUndefined();
    expect(context.components[1]?.config).not.toBeNull();
  });

  it('distingue /dbup de /health sur la même adresse : API et base', async () => {
    const model = new FakeModel([okResponse(proposalText({ action: 'escalate', target: null, parameters: {} }))]);
    const { diagnoser, record } = setup(model, fakeCollectors(), {}, {
      policyName: "[DEV] Base, via l'API (/dbup) injoignable",
      resourceType: 'uptime_url',
      resourceLabels: { host: 'my-api-300788231817.europe-west9.run.app' },
    });
    await diagnoser.diagnose(record);
    const context = model.contexts[0] as DiagnosisContext;
    expect(context.components.filter((c) => c.role === 'alert').map((c) => c.id)).toEqual(['my-api', 'database']);
  });

  it('laisse le modèle enquêter avec les outils fermés, et contrôle chaque résultat', async () => {
    const model = new FakeModel([
      {
        toolCalls: [
          { name: 'get_application_errors', args: { component: 'my-web-app', window_hours: '24' } },
          { name: 'get_component_config', args: { component: 'base-de-prod' } },
          { name: 'get_component_config', args: { component: 'database', url: 'https://exemple' } },
          { name: 'run_command', args: { component: 'my-api' } },
        ],
      },
      okResponse(),
    ]);
    const { diagnoser, record, repository } = setup(model);
    expect(await diagnoser.diagnose(record)).toBe('done');
    expect(model.toolResults[0]).toMatchObject({ component: 'my-web-app', result: [{ severity: 'ERROR' }] });
    expect(model.toolResults.slice(1)).toEqual([
      { error: 'invalid_arguments' },
      { error: 'invalid_arguments' },
      { error: 'unknown_tool' },
    ]);
    expect(repository.diagnoses[0]?.toolCalls.map((c) => c.outcome)).toEqual([
      'ok',
      'invalid_arguments',
      'invalid_arguments',
      'unknown_tool',
    ]);
  });

  it('ne rend jamais au modèle un résultat d\u2019outil qui contient encore une donnée personnelle', async () => {
    const model = new FakeModel([
      { toolCalls: [{ name: 'get_revisions', args: { component: 'my-web-app' } }] },
      okResponse(),
    ]);
    const collectors = fakeCollectors({
      revisions: (t) =>
        Promise.resolve(
          t.service === 'my-web-app'
            ? [{ name: 'jean@exemple.fr', createdAt: null, trafficPercent: 100, ready: true }]
            : [{ name: 'my-api-00042-abc', createdAt: '2026-12-18T16:00:00Z', trafficPercent: 0, ready: true }],
        ),
    });
    const { diagnoser, record, repository } = setup(model, collectors);
    await diagnoser.diagnose(record);
    expect(model.toolResults).toEqual([{ error: 'refused_personal_data' }]);
    expect(repository.diagnoses[0]?.toolCalls[0]?.outcome).toBe('refused_personal_data');
  });

  it('n\u2019offre les outils qu\u2019à la première tentative, et journalise son échec', async () => {
    const model = new FakeModel([new Error('HTTP 400 INVALID_ARGUMENT POST /v1/…:generateContent'), okResponse()]);
    const { diagnoser, record, logger } = setup(model);
    expect(await diagnoser.diagnose(record)).toBe('done');
    expect(model.toolsOffered).toEqual([true, false]);
    expect(logger.entries.find((e) => e.event === 'diagnosis_attempt_failed')).toMatchObject({
      fields: { attempt: 1, withTools: true, reason: expect.stringContaining('HTTP 400') },
    });
  });

  it('n\u2019appelle pas le modèle si une donnée personnelle subsiste', async () => {
    const model = new FakeModel([okResponse()]);
    const collectors = fakeCollectors({
      cloudRunConfig: () => Promise.resolve(fakeCloudRunConfig({ serviceAccount: 'jean@exemple.fr' })),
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
    expect(repository.diagnoses[0]?.contextGaps).toEqual(['my-api:monitoring']);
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
