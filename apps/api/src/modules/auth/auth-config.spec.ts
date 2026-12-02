import {
  authRateLimit,
  resolveJwtSecret,
  resolveMfaEncryptionKey,
} from './auth-config.js';

describe('resolveJwtSecret', () => {
  it('utilise JWT_SECRET quand elle est assez longue', () => {
    const secret = 'x'.repeat(40);
    expect(resolveJwtSecret({ JWT_SECRET: secret })).toBe(secret);
  });

  it('refuse une clé trop courte', () => {
    expect(() => resolveJwtSecret({ JWT_SECRET: 'court' })).toThrow(
      'au moins 32',
    );
  });

  it('refuse de démarrer sur Cloud Run sans clé', () => {
    expect(() => resolveJwtSecret({ ENV: 'dev' })).toThrow('obligatoire');
    expect(() => resolveJwtSecret({ ENV: 'prod' })).toThrow('obligatoire');
  });

  it('génère une clé temporaire hors de Cloud Run', () => {
    expect(resolveJwtSecret({}).length).toBeGreaterThanOrEqual(32);
  });
});

describe('authRateLimit', () => {
  it('vaut 10 par défaut et accepte une valeur entière positive', () => {
    expect(authRateLimit({})).toBe(10);
    expect(authRateLimit({ AUTH_RATE_LIMIT: '50' })).toBe(50);
    expect(authRateLimit({ AUTH_RATE_LIMIT: 'abc' })).toBe(10);
  });
});

describe('resolveMfaEncryptionKey', () => {
  it('utilise MFA_ENCRYPTION_KEY quand elle est assez longue', () => {
    const key = 'k'.repeat(40);
    expect(resolveMfaEncryptionKey({ MFA_ENCRYPTION_KEY: key })).toBe(key);
  });

  it('refuse une clé trop courte', () => {
    expect(() =>
      resolveMfaEncryptionKey({ MFA_ENCRYPTION_KEY: 'court' }),
    ).toThrow('au moins 32');
  });

  it('refuse de démarrer sur Cloud Run sans clé', () => {
    expect(() => resolveMfaEncryptionKey({ ENV: 'prod' })).toThrow(
      'obligatoire',
    );
  });

  it('génère une clé temporaire hors de Cloud Run', () => {
    expect(resolveMfaEncryptionKey({}).length).toBeGreaterThanOrEqual(32);
  });
});
