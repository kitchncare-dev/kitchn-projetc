import { arrivalState, distanceMeters, nextArrivalStep } from './arrival.js';

const rule = { radiusM: 200, minutes: 10 };
const at = (minutes: number) => new Date(Date.UTC(2026, 11, 4, 10, minutes));

describe('distanceMeters', () => {
  it('mesure la distance à vol d’oiseau', () => {
    const creteil = { latitude: 48.7904, longitude: 2.4556 };
    expect(distanceMeters(creteil, creteil)).toBe(0);
    // ~0,001° de latitude ≈ 111 m
    expect(
      distanceMeters(creteil, { latitude: 48.7914, longitude: 2.4556 }),
    ).toBeGreaterThanOrEqual(110);
    expect(
      distanceMeters(creteil, { latitude: 48.7914, longitude: 2.4556 }),
    ).toBeLessThanOrEqual(112);
    // Créteil - Sucy-en-Brie : ~5,3 km
    const km =
      distanceMeters(creteil, { latitude: 48.7697, longitude: 2.5228 }) / 1000;
    expect(km).toBeGreaterThan(5);
    expect(km).toBeLessThan(5.6);
  });
});

describe('nextArrivalStep', () => {
  it('commence la présence à la première position dans le rayon', () => {
    expect(nextArrivalStep(null, 150, rule, at(0))).toEqual({
      onSiteSince: at(0),
      confirmed: false,
    });
  });

  it('confirme l’arrivée après 10 minutes de présence', () => {
    expect(nextArrivalStep(at(0), 120, rule, at(9))).toEqual({
      onSiteSince: at(0),
      confirmed: false,
    });
    expect(nextArrivalStep(at(0), 200, rule, at(10))).toEqual({
      onSiteSince: at(0),
      confirmed: true,
    });
  });

  it('une position hors du rayon interrompt la présence (simple passage)', () => {
    expect(nextArrivalStep(at(0), 201, rule, at(12))).toEqual({
      onSiteSince: null,
      confirmed: false,
    });
    // Retour dans le rayon : la présence recommence
    expect(nextArrivalStep(null, 50, rule, at(13))).toEqual({
      onSiteSince: at(13),
      confirmed: false,
    });
  });
});

describe('arrivalState', () => {
  it('distingue absent, en vérification et arrivé', () => {
    expect(arrivalState(null, null)).toBe('NOT_ON_SITE');
    expect(arrivalState(at(0), null)).toBe('CHECKING');
    expect(arrivalState(at(0), at(10))).toBe('CONFIRMED');
  });
});
