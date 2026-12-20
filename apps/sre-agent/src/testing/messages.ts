// Messages de test : enveloppe Pub/Sub autour d'une charge utile JSON.

export function pushEnvelope(
  payload: unknown,
  options: { messageId?: string; attributes?: Record<string, string>; publishTime?: string } = {},
): unknown {
  return {
    message: {
      data: Buffer.from(JSON.stringify(payload), 'utf8').toString('base64'),
      attributes: options.attributes,
      messageId: options.messageId ?? 'msg-1',
      publishTime: options.publishTime ?? '2026-12-19T10:00:00Z',
    },
    subscription: 'projects/aiops/subscriptions/sre-agent-sub',
  };
}

export function monitoringIncident(overrides: Record<string, unknown> = {}): unknown {
  return {
    version: '1.2',
    incident: {
      incident_id: '0.abc123',
      scoping_project_id: 'kitchn-dev-515310',
      state: 'open',
      started_at: 1_797_670_800,
      ended_at: null,
      policy_name: 'API : erreurs serveur (dev)',
      condition_name: 'Taux de 5xx',
      summary: 'Taux de réponses 5xx de my-api au-dessus de 5 %',
      severity: 'Critical',
      resource: {
        type: 'cloud_run_revision',
        labels: { service_name: 'my-api', location: 'europe-west9', user_email: 'ne-doit-pas-passer@example.com' },
      },
      ...overrides,
    },
  };
}
