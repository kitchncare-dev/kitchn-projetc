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

  it('refuse tout niveau d\u2019autonomie autre que L1 (ADR 0020 à 0022 non acceptés)', () => {
    expect(() => loadConfig({ ...base, AUTONOMY_LEVEL: 'L3' })).toThrow();
  });

  it('refuse de démarrer sans projet surveillé ni compte de push', () => {
    expect(() => loadConfig({ ...base, MONITORED_PROJECTS: '' })).toThrow();
    expect(() => loadConfig({ ...base, PUSH_SERVICE_ACCOUNT: undefined })).toThrow();
  });
});
