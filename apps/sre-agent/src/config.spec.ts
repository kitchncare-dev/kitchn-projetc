import { loadConfig } from './config.js';

const base = {
  SRE_ENV: 'dev',
  GCP_PROJECT_ID: 'kitchn-aiops-dev',
  PUSH_AUDIENCE: 'sre-agent-dev',
  PUSH_SERVICE_ACCOUNT: 'sre-pubsub-push-sa@kitchn-aiops-dev.iam.gserviceaccount.com',
  MONITORED_PROJECTS: 'kitchn-dev-515310, ',
};

describe('loadConfig', () => {
  it('lit la configuration posée par Terraform', () => {
    expect(loadConfig(base)).toMatchObject({
      env: 'dev',
      port: 8080,
      autonomyLevel: 'L1',
      monitoredProjects: ['kitchn-dev-515310'],
    });
  });

  it('accepte L2 (approbation sur Telegram) mais jamais L3', () => {
    expect(loadConfig({ ...base, AUTONOMY_LEVEL: 'L2' }).autonomyLevel).toBe('L2');
    expect(() => loadConfig({ ...base, AUTONOMY_LEVEL: 'L3' })).toThrow();
  });

  it('pont Telegram facultatif : absent, ni notification ni route d\u2019approbation', () => {
    expect(loadConfig(base).bridge).toEqual({ url: null, audience: 'telegram-bridge-sre', serviceAccount: null, approvalAudience: null });
    expect(() => loadConfig({ ...base, APPROVER_SERVICE_ACCOUNT: 'pas-un-email' })).toThrow();
  });

  it('refuse de démarrer sans projet surveillé ni compte de push', () => {
    expect(() => loadConfig({ ...base, MONITORED_PROJECTS: '' })).toThrow();
    expect(() => loadConfig({ ...base, PUSH_SERVICE_ACCOUNT: undefined })).toThrow();
  });
});
