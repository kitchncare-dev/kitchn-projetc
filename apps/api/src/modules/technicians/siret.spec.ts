import { isValidSiret } from './siret.js';

describe('isValidSiret', () => {
  it('accepte des SIRET dont la clé de Luhn est correcte', () => {
    expect(isValidSiret('73282932000074')).toBe(true);
    expect(isValidSiret('55203253400646')).toBe(true);
  });

  it('refuse une clé fausse, un format invalide', () => {
    expect(isValidSiret('73282932000075')).toBe(false);
    expect(isValidSiret('7328293200007')).toBe(false);
    expect(isValidSiret('7328293200007A')).toBe(false);
    expect(isValidSiret('')).toBe(false);
  });

  it('applique la règle particulière de La Poste', () => {
    expect(isValidSiret('35600000049837')).toBe(true);
    expect(isValidSiret('35600000049838')).toBe(false);
  });
});
