import { buildPoolConfig, iamUserFromEmail } from './database-config.js';

const iam = {
  user: vi.fn(async () => 'sa-app-runtime@kitchn-dev-515310.iam'),
  token: vi.fn(async () => 'jeton'),
};

describe('buildPoolConfig', () => {
  it('utilise DATABASE_URL sans le paramètre schema de Prisma', async () => {
    const config = await buildPoolConfig(
      { DATABASE_URL: 'postgresql://u:p@localhost:5432/app?schema=app' },
      iam,
    );
    expect(config.connectionString).toBe('postgresql://u:p@localhost:5432/app');
    expect(iam.user).not.toHaveBeenCalled();
  });

  it('se connecte sur Cloud Run avec l’utilisateur IAM, sans mot de passe stocké', async () => {
    const config = await buildPoolConfig({ DB_HOST: '10.20.0.3' }, iam);
    expect(config).toMatchObject({
      host: '10.20.0.3',
      database: 'app',
      user: 'sa-app-runtime@kitchn-dev-515310.iam',
      ssl: { rejectUnauthorized: false },
    });
    expect(config.password).toBe(iam.token);
  });

  it('refuse de démarrer sans adresse de base', async () => {
    await expect(buildPoolConfig({}, iam)).rejects.toThrow(
      'DATABASE_URL ou DB_HOST',
    );
  });
});

describe('iamUserFromEmail', () => {
  it('retire le suffixe du compte de service', () => {
    expect(
      iamUserFromEmail(
        'sa-app-runtime@kitchn-dev-515310.iam.gserviceaccount.com',
      ),
    ).toBe('sa-app-runtime@kitchn-dev-515310.iam');
  });
});
