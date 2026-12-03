import { resolveRedisOptions } from './redis-config.js';

describe('resolveRedisOptions', () => {
  it('connexion TLS avec mot de passe quand Terraform pose les variables', () => {
    const options = resolveRedisOptions({
      REDIS_HOST: '10.1.2.3',
      REDIS_PORT: '6378',
      REDIS_AUTH: 'secret',
      REDIS_CA_CERT: '-----BEGIN CERTIFICATE-----',
      ENV: 'prod',
    });
    expect(options).toMatchObject({
      host: '10.1.2.3',
      port: 6378,
      password: 'secret',
      maxRetriesPerRequest: null,
      tls: { ca: '-----BEGIN CERTIFICATE-----' },
    });
  });

  it('obligatoire sur Cloud Run, facultative ailleurs', () => {
    expect(() => resolveRedisOptions({ ENV: 'dev' })).toThrow(/REDIS_HOST/);
    expect(resolveRedisOptions({})).toBeNull();
    expect(resolveRedisOptions({ REDIS_HOST: 'localhost' })).toMatchObject({
      port: 6379,
      tls: undefined,
      password: undefined,
    });
  });
});
