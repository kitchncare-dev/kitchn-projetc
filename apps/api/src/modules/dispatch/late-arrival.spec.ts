import { describe, expect, it } from 'vitest';
import {
  expectedArrival,
  nextLateStep,
  travelMinutes,
  type LateState,
} from './late-arrival.js';

const rule = {
  travelSpeedKmh: 40,
  travelDetourPercent: 130,
  arrivalMarginMinutes: 15,
  arrivalMarginPercent: 50,
};
const t0 = new Date('2026-12-15T10:00:00Z');
const at = (minutes: number) => new Date(t0.getTime() + minutes * 60_000);

describe('estimation du trajet (R24)', () => {
  it('distance × détour ÷ vitesse, arrondi à la minute supérieure', () => {
    // 20 km × 1,3 = 26 km à 40 km/h = 39 min
    expect(travelMinutes(20_000, rule)).toBe(39);
    expect(travelMinutes(0, rule)).toBe(0);
  });

  it('marge : le plus grand de 15 min et de 50 % du trajet', () => {
    // 39 min + max(15, 20) = 59 min
    expect(expectedArrival(t0, 20_000, rule)).toEqual(at(59));
    // 5 km : 10 min + 15 min
    expect(expectedArrival(t0, 5_000, rule)).toEqual(at(25));
    // Distance inconnue : la marge seule
    expect(expectedArrival(t0, null, rule)).toEqual(at(15));
  });
});

describe('contrôle du retard (R24)', () => {
  const base: LateState = {
    expectedArrivalAt: at(30),
    lateCheckAt: null,
    lateCheckDistanceM: null,
    last: null,
    earlier: null,
  };

  it('rien avant l’heure prévue, ni sans heure prévue', () => {
    expect(nextLateStep(base, 10, at(29))).toEqual({ kind: 'none' });
    expect(
      nextLateStep({ ...base, expectedArrivalAt: null }, 10, at(90)),
    ).toEqual({ kind: 'none' });
  });

  it('en retard mais se rapproche : nouvelle estimation', () => {
    const state = {
      ...base,
      last: { distanceM: 2_000, at: at(30.5) },
      earlier: { distanceM: 4_000, at: at(24) },
    };
    expect(nextLateStep(state, 10, at(31))).toEqual({
      kind: 'progress',
      distanceM: 2_000,
    });
  });

  it('en retard sans position récente ou sans progrès : on demande', () => {
    expect(nextLateStep(base, 10, at(31))).toEqual({
      kind: 'ask',
      distanceM: null,
    });
    const still = {
      ...base,
      last: { distanceM: 4_000, at: at(30.5) },
      earlier: { distanceM: 4_100, at: at(24) },
    };
    expect(nextLateStep(still, 10, at(31))).toEqual({
      kind: 'ask',
      distanceM: 4_000,
    });
    // Position trop ancienne : ignorée
    const old = { ...still, last: { distanceM: 100, at: at(20) } };
    expect(nextLateStep(old, 10, at(31))).toEqual({
      kind: 'ask',
      distanceM: null,
    });
  });

  it('après la question : progrès, attente, puis désistement', () => {
    const asked = { ...base, lateCheckAt: at(31), lateCheckDistanceM: 4_000 };
    expect(nextLateStep(asked, 10, at(35))).toEqual({ kind: 'none' });
    expect(
      nextLateStep(
        { ...asked, last: { distanceM: 3_500, at: at(36) } },
        10,
        at(37),
      ),
    ).toEqual({ kind: 'progress', distanceM: 3_500 });
    // Position reçue mais immobile : pas de progrès
    expect(
      nextLateStep(
        { ...asked, last: { distanceM: 3_900, at: at(40.5) } },
        10,
        at(41),
      ),
    ).toEqual({ kind: 'withdraw' });
    expect(nextLateStep(asked, 10, at(41))).toEqual({ kind: 'withdraw' });
  });

  it('position inconnue lors de la question : toute position récente compte comme progrès', () => {
    const asked = { ...base, lateCheckAt: at(31), lateCheckDistanceM: null };
    expect(
      nextLateStep(
        { ...asked, last: { distanceM: 8_000, at: at(33) } },
        10,
        at(34),
      ),
    ).toEqual({ kind: 'progress', distanceM: 8_000 });
  });
});
