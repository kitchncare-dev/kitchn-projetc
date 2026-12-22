import type { AddressInfo } from 'node:net';

import { InMemoryIncidentRepository } from './incidents/repository.js';
import type { PushVerifier } from './ingestion/push-auth.js';
import { MemoryLogger } from './observability/logger.js';
import { Diagnoser } from './diagnostics/diagnoser.js';
import type { ApprovalService } from './approvals/approval-service.js';
import { BaselineService } from './baselines/baseline-service.js';
import { buildServer } from './server.js';
import type { VerificationService } from './verification/verifier.js';
import { fakeCollectors, FakeModel, okResponse, testDecider, testDiagnoserOptions } from './testing/fakes.js';
import { monitoringIncident, pushEnvelope } from './testing/messages.js';

const acceptToken: PushVerifier = { verify: (h) => Promise.resolve(h === 'Bearer bon-jeton') };

const approvalService = {
  answer: (token: string, approved: boolean) =>
    Promise.resolve({ status: approved ? 'executed' : 'rejected', message: `réponse ${token}` }),
  control: (command: string) => Promise.resolve({ message: `commande ${command}` }),
} as unknown as ApprovalService;
const bridgeToken: PushVerifier = { verify: (h) => Promise.resolve(h === 'Bearer jeton-du-pont') };

async function start(
  repository = new InMemoryIncidentRepository(),
  model?: FakeModel,
  withBaselines = false,
  verification?: VerificationService,
) {
  const logger = new MemoryLogger();
  const baselines = withBaselines
    ? new BaselineService({
        repository,
        collectors: fakeCollectors(),
        logger,
        project: 'kitchn-dev-515310',
        region: 'europe-west9',
        services: ['my-api'],
      })
    : undefined;
  const diagnoser = model
    ? new Diagnoser(model, fakeCollectors(), repository, logger, testDiagnoserOptions(), testDecider(repository, logger, () => new Date()))
    : undefined;
  const server = buildServer({
    repository,
    logger,
    verifier: acceptToken,
    monitoredProjects: ['kitchn-dev-515310'],
    diagnoser,
    baselines,
    verification,
    approvals: { service: approvalService, verifier: bridgeToken },
    now: () => new Date('2026-12-19T12:00:00Z'),
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  const post = (body: unknown, token = 'bon-jeton') =>
    fetch(`http://127.0.0.1:${port}/pubsub/alerts`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  return { server, logger, repository, port, post };
}

describe('serveur sre-agent', () => {
  let ctx: Awaited<ReturnType<typeof start>>;
  afterEach(() => new Promise<void>((resolve) => ctx.server.close(() => resolve())));

  it('répond à /health sans jeton', async () => {
    ctx = await start();
    const res = await fetch(`http://127.0.0.1:${ctx.port}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'OK' });
  });

  it('approbations et commandes : seulement avec le jeton du pont, corps strict', async () => {
    ctx = await start();
    const call = (path: string, body: unknown, token = 'jeton-du-pont') =>
      fetch(`http://127.0.0.1:${ctx.port}${path}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    // Le jeton de Pub/Sub n'ouvre pas les approbations
    expect((await call('/approvals', { token: 'abcdefgh12', approved: true }, 'bon-jeton')).status).toBe(401);
    const ok = await call('/approvals', { token: 'abcdefgh12', approved: true });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ status: 'executed', message: 'réponse abcdefgh12' });
    expect((await call('/approvals', { token: 'x', approved: true })).status).toBe(400);
    expect((await call('/approvals', { token: 'abcdefgh12', approved: 'oui' })).status).toBe(400);
    expect(await (await call('/control', { command: 'breaker_reset' })).json()).toEqual({ message: 'commande breaker_reset' });
    expect((await call('/control', { command: 'maintenance_status' })).status).toBe(200);
    expect((await call('/control', { command: 'rm -rf' })).status).toBe(400);
  });

  it('refuse un message sans jeton valide', async () => {
    ctx = await start();
    const res = await ctx.post(pushEnvelope(monitoringIncident()), 'mauvais');
    expect(res.status).toBe(401);
    expect(ctx.repository.incidents.size).toBe(0);
  });

  it('enregistre une alerte une seule fois, même livrée deux fois', async () => {
    ctx = await start();
    const message = pushEnvelope(monitoringIncident(), { messageId: 'm-42' });
    expect((await ctx.post(message)).status).toBe(204);
    expect((await ctx.post(message)).status).toBe(204);
    expect(ctx.repository.incidents.size).toBe(1);
    const [incident] = [...ctx.repository.incidents.values()];
    expect(incident).toMatchObject({ state: 'FIRING', eventCount: 1, decision: 'observation_only' });
    expect(ctx.logger.events()).toContain('message_duplicate');
  });

  it('accuse sans rejouer un message illisible ou d\u2019un projet non surveillé', async () => {
    ctx = await start();
    expect((await ctx.post('{pas du json')).status).toBe(204);
    expect((await ctx.post(pushEnvelope({ hello: 1 }))).status).toBe(204);
    const other = pushEnvelope(monitoringIncident({ scoping_project_id: 'autre-projet' }), { messageId: 'm-2' });
    expect((await ctx.post(other)).status).toBe(204);
    expect(ctx.repository.incidents.size).toBe(0);
    expect(ctx.logger.events()).toEqual(['message_invalid', 'message_invalid', 'alert_received', 'alert_ignored_project']);
  });

  it("journalise en ERROR un état inconnu, avec les noms des champs reçus mais pas leurs valeurs", async () => {
    ctx = await start();
    const res = await ctx.post(pushEnvelope(monitoringIncident({ state: 'acknowledged' }), { messageId: 'm-9' }));
    expect(res.status).toBe(204);
    const entry = ctx.logger.entries.find((e) => e.event === 'message_invalid');
    expect(entry?.severity).toBe('ERROR');
    expect(entry?.fields.reason).toBe('unknown_state');
    expect(entry?.fields.keys).toContain('incident.state');
    expect(JSON.stringify(entry?.fields)).not.toContain('acknowledged');
  });

  it('enregistre le battement', async () => {
    ctx = await start();
    const res = await ctx.post(pushEnvelope({ kind: 'heartbeat' }, { attributes: { kind: 'heartbeat' }, messageId: 'hb-1' }));
    expect(res.status).toBe(204);
    expect(ctx.repository.heartbeats).toHaveLength(1);
    expect(ctx.logger.events()).toContain('heartbeat_recorded');
  });

  it('au battement, capture la configuration de référence (une fois par battement)', async () => {
    const repository = new InMemoryIncidentRepository();
    ctx = await start(repository, undefined, true);
    const beat = pushEnvelope({ kind: 'heartbeat' }, { attributes: { kind: 'heartbeat' }, messageId: 'hb-2' });
    expect((await ctx.post(beat)).status).toBe(204);
    expect(repository.baselines.get('my-api')).toMatchObject({ ingress: 'INGRESS_TRAFFIC_ALL', by: 'auto' });
    repository.baselines.clear();
    await ctx.post(beat);
    expect(repository.baselines.size).toBe(0);
  });

  it('top de vérification et battement : balayage des actions ; une erreur est journalisée, le message accusé', async () => {
    let sweeps = 0;
    let broken = false;
    const verification = {
      sweep: () => {
        sweeps += 1;
        return broken ? Promise.reject(new Error('Firestore indisponible')) : Promise.resolve({ checked: 1, succeeded: 0, failed: 0 });
      },
    } as unknown as VerificationService;
    ctx = await start(new InMemoryIncidentRepository(), undefined, false, verification);
    expect((await ctx.post(pushEnvelope({}, { attributes: { kind: 'verify' }, messageId: 'v-1' }))).status).toBe(204);
    expect(await ctx.post(pushEnvelope({ kind: 'heartbeat' }, { attributes: { kind: 'heartbeat' }, messageId: 'hb-3' }))).toHaveProperty('status', 204);
    expect(sweeps).toBe(2);
    expect(ctx.logger.events()).toContain('verification_sweep');
    broken = true;
    expect((await ctx.post(pushEnvelope({}, { attributes: { kind: 'verify' }, messageId: 'v-2' }))).status).toBe(204);
    expect(ctx.logger.events()).toContain('verification_sweep_failed');
  });

  it("diagnostique à l'ouverture, pas à la fermeture ni sur un doublon", async () => {
    const model = new FakeModel([okResponse(), okResponse()]);
    ctx = await start(new InMemoryIncidentRepository(), model);
    const opened = pushEnvelope(monitoringIncident(), { messageId: 'o-1' });
    expect((await ctx.post(opened)).status).toBe(204);
    expect((await ctx.post(opened)).status).toBe(204);
    const closed = pushEnvelope(monitoringIncident({ state: 'closed', ended_at: 1_797_671_400 }), { messageId: 'c-1' });
    expect((await ctx.post(closed)).status).toBe(204);
    expect(model.contexts).toHaveLength(1);
    expect(ctx.repository.diagnoses).toHaveLength(1);
  });

  it('mode maintenance : alerte enregistrée, sans diagnostic', async () => {
    const model = new FakeModel([okResponse()]);
    const repository = new InMemoryIncidentRepository();
    repository.maintenance = true;
    ctx = await start(repository, model);
    expect((await ctx.post(pushEnvelope(monitoringIncident(), { messageId: 'm-1' }))).status).toBe(204);
    expect(repository.incidents.size).toBe(1);
    expect(model.contexts).toHaveLength(0);
    expect(ctx.logger.events()).toContain('diagnosis_skipped_maintenance');
  });

  it('accuse le message même si le modèle est en panne', async () => {
    const model = new FakeModel([new Error('Vertex indisponible'), new Error('Vertex indisponible')]);
    ctx = await start(new InMemoryIncidentRepository(), model);
    const res = await ctx.post(pushEnvelope(monitoringIncident(), { messageId: 'p-1' }));
    expect(res.status).toBe(204);
    expect(ctx.repository.diagnoses[0]?.status).toBe('unavailable');
  });

  it('demande une nouvelle livraison si le registre est indisponible', async () => {
    const broken = new InMemoryIncidentRepository();
    broken.recordAlert = () => Promise.reject(new Error('Firestore indisponible'));
    ctx = await start(broken);
    const res = await ctx.post(pushEnvelope(monitoringIncident()));
    expect(res.status).toBe(503);
    expect(ctx.logger.entries.at(-1)).toMatchObject({ severity: 'ERROR', event: 'registry_unavailable' });
  });
});
