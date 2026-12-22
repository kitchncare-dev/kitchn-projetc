import { monitoringIncident, pushEnvelope } from '../testing/messages.js';
import { parsePushMessage } from './event-parser.js';

describe('parsePushMessage', () => {
  it('lit une alerte Monitoring ouverte et ne garde que les étiquettes de la liste blanche', () => {
    const parsed = parsePushMessage(pushEnvelope(monitoringIncident()));
    expect(parsed.kind).toBe('alert');
    if (parsed.kind !== 'alert') return;
    expect(parsed.alert).toMatchObject({
      sourceIncidentId: '0.abc123',
      state: 'FIRING',
      project: 'kitchn-dev-515310',
      policyName: 'API : erreurs serveur (dev)',
      resourceType: 'cloud_run_revision',
      resourceLabels: { service_name: 'my-api', location: 'europe-west9' },
    });
    expect(parsed.alert.resourceLabels).not.toHaveProperty('user_email');
    expect(parsed.alert.occurredAt.toISOString()).toBe(new Date(1_797_670_800 * 1000).toISOString());
  });

  it('complète les étiquettes par celles de la métrique (alerte sur une métrique de journal)', () => {
    const parsed = parsePushMessage(
      pushEnvelope(
        monitoringIncident({
          resource: { type: 'cloud_run_revision', labels: { project_id: 'kitchn-dev-515310' } },
          metric: { type: 'logging.googleapis.com/user/error_logs', labels: { service_name: 'my-web-app', user_id: 'x' } },
        }),
      ),
    );
    expect(parsed.kind === 'alert' && parsed.alert.resourceLabels).toEqual({
      project_id: 'kitchn-dev-515310',
      service_name: 'my-web-app',
    });
  });

  it('lit une fermeture avec sa date de fin', () => {
    const parsed = parsePushMessage(pushEnvelope(monitoringIncident({ state: 'closed', ended_at: 1_797_671_400 })));
    expect(parsed.kind === 'alert' && parsed.alert.state).toBe('RESOLVED');
    expect(parsed.kind === 'alert' && parsed.alert.occurredAt.getTime()).toBe(1_797_671_400 * 1000);
  });

  it('reconnaît le battement par attribut ou par contenu', () => {
    expect(parsePushMessage(pushEnvelope({}, { attributes: { kind: 'heartbeat' } })).kind).toBe('heartbeat');
    expect(parsePushMessage(pushEnvelope({ kind: 'heartbeat' })).kind).toBe('heartbeat');
    // Top de vérification (Cloud Scheduler, toutes les 5 min)
    expect(parsePushMessage(pushEnvelope({}, { attributes: { kind: 'verify' } })).kind).toBe('verify');
    expect(parsePushMessage(pushEnvelope({ kind: 'verify' })).kind).toBe('verify');
  });

  it('refuse sans planter : enveloppe, données, format, état inconnus', () => {
    expect(parsePushMessage({ foo: 1 })).toMatchObject({ kind: 'invalid', reason: 'envelope' });
    expect(
      parsePushMessage({ message: { messageId: 'm', data: Buffer.from('pas du json').toString('base64') } }),
    ).toMatchObject({ kind: 'invalid', reason: 'data_not_json' });
    expect(parsePushMessage(pushEnvelope({ hello: 'world' }))).toMatchObject({
      kind: 'invalid',
      reason: 'not_monitoring_incident',
    });
    expect(parsePushMessage(pushEnvelope(monitoringIncident({ state: 'acknowledged' })))).toMatchObject({
      kind: 'invalid',
      reason: 'unknown_state',
    });
  });

  it('coupe un résumé trop long', () => {
    const parsed = parsePushMessage(pushEnvelope(monitoringIncident({ summary: 'x'.repeat(2000) })));
    expect(parsed.kind === 'alert' && parsed.alert.summary?.length).toBe(500);
  });
});
