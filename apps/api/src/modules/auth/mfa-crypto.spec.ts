import { MfaCipher } from './mfa-crypto.js';

describe('MfaCipher', () => {
  const cipher = new MfaCipher(
    'clé de test suffisamment longue pour le chiffrement',
  );
  const secret = Buffer.from('0123456789abcdefghij');

  it('déchiffre ce qu’il a chiffré, avec un vecteur différent à chaque fois', () => {
    const first = cipher.encrypt(secret, 'user-1');
    expect(first.startsWith('v1.')).toBe(true);
    expect(cipher.encrypt(secret, 'user-1')).not.toBe(first);
    expect(cipher.decrypt(first, 'user-1')).toEqual(secret);
  });

  it('refuse un secret recopié sur un autre compte, ou une autre clé', () => {
    const payload = cipher.encrypt(secret, 'user-1');
    expect(() => cipher.decrypt(payload, 'user-2')).toThrow();
    expect(() =>
      new MfaCipher('une autre clé tout aussi longue que la première').decrypt(
        payload,
        'user-1',
      ),
    ).toThrow();
    expect(() => cipher.decrypt('v0.a.b.c', 'user-1')).toThrow();
  });
});
