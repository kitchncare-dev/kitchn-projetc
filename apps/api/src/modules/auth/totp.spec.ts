import {
  base32Decode,
  base32Encode,
  generateRecoveryPhrase,
  normalizeRecoveryPhrase,
  otpauthUrl,
  totpCode,
  totpStep,
  verifyTotp,
} from './totp.js';

// Vecteurs de test de la RFC 6238 (annexe B), SHA-1, secret ASCII « 12345678901234567890 »
const RFC_SECRET = Buffer.from('12345678901234567890');

describe('TOTP (RFC 6238)', () => {
  it.each([
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ])('à t=%i donne %s (8 chiffres)', (time, expected) => {
    expect(totpCode(RFC_SECRET, totpStep(time * 1000), 8)).toBe(expected);
  });

  it('accepte le pas courant et ses voisins, renvoie le pas reconnu', () => {
    const now = 1111111109 * 1000;
    const step = totpStep(now);
    expect(verifyTotp(RFC_SECRET, '081804', now)).toBe(step);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now)).toBe(
      step - 1,
    );
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now)).toBe(
      step + 1,
    );
    expect(
      verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 2), now),
    ).toBeNull();
  });

  it('refuse un code mal formé', () => {
    expect(verifyTotp(RFC_SECRET, '12345')).toBeNull();
    expect(verifyTotp(RFC_SECRET, 'abcdef')).toBeNull();
  });

  it('encode et décode en base32 (RFC 4648)', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar');
    expect(base32Decode('mzxw 6ytb-oi').toString()).toBe('foobar');
    expect(() => base32Decode('MZ1')).toThrow();
  });

  it('construit l’adresse otpauth', () => {
    expect(otpauthUrl('MZXW6YTBOI', 'a@example.com')).toBe(
      'otpauth://totp/Kitchn%3Aa%40example.com?secret=MZXW6YTBOI&issuer=Kitchn&algorithm=SHA1&digits=6&period=30',
    );
  });

  it('génère une phrase de secours lisible, normalisable', () => {
    const phrase = generateRecoveryPhrase();
    expect(phrase).toMatch(/^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/);
    expect(generateRecoveryPhrase()).not.toBe(phrase);
    expect(normalizeRecoveryPhrase(' abcd-efgh ijkl ')).toBe('ABCDEFGHIJKL');
  });
});
