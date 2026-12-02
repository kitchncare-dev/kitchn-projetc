import { REDACTED, redact } from './redact.js';

describe('redact (journal d’audit sans secret)', () => {
  it('masque les champs sensibles, à toute profondeur', () => {
    expect(
      redact({
        email: 'a@example.com',
        password: 'secret',
        passwordHash: 'x',
        nested: { refresh_token: 't', apiKey: 'k', role: 'ADMIN' },
        list: [{ totp_secret: 's', code: 'ok' }],
      }),
    ).toEqual({
      email: 'a@example.com',
      password: REDACTED,
      passwordHash: REDACTED,
      nested: { refresh_token: REDACTED, apiKey: REDACTED, role: 'ADMIN' },
      list: [{ totp_secret: REDACTED, code: 'ok' }],
    });
  });

  it('convertit les dates et ignore les valeurs non sérialisables', () => {
    const date = new Date('2026-12-02T10:00:00.000Z');
    expect(
      redact({ at: date, skip: undefined, fn: () => 1, big: BigInt(5) }),
    ).toEqual({ at: '2026-12-02T10:00:00.000Z', big: '5' });
    expect(redact(undefined)).toBeNull();
    expect(redact(['a', 1, true])).toEqual(['a', 1, true]);
  });

  it('coupe les structures trop profondes', () => {
    const deep = { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } };
    expect(JSON.stringify(redact(deep))).toContain(REDACTED);
  });
});
