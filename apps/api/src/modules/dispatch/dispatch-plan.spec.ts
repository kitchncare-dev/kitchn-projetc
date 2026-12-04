import {
  nextZone,
  shouldNotify,
  shouldProposeIncrease,
  waveEnd,
  zoneForDistance,
} from './dispatch-plan.js';

const settings = {
  zoneAKm: 10,
  zoneBKm: 25,
  urgentWaveMinutes: 10,
  normalWaveMinutes: 40,
  scheduledWaveMinutes: 360,
  scheduledCutoffHours: 24,
};
const now = new Date('2026-12-04T10:00:00.000Z');
const plus = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

describe('zones', () => {
  it('A, B, C selon la distance ; distance inconnue : C', () => {
    expect(zoneForDistance(3, settings)).toBe('A');
    expect(zoneForDistance(10, settings)).toBe('A');
    expect(zoneForDistance(18, settings)).toBe('B');
    expect(zoneForDistance(40, settings)).toBe('C');
    expect(zoneForDistance(null, settings)).toBe('C');
    expect(nextZone('A')).toBe('B');
    expect(nextZone('B')).toBe('C');
    expect(nextZone('C')).toBeNull();
  });
});

describe('waveEnd', () => {
  it('durée selon l’urgence', () => {
    expect(waveEnd(now, 'URGENT', null, settings)).toEqual(plus(10));
    expect(waveEnd(now, 'NORMAL', null, settings)).toEqual(plus(40));
  });

  it('planifiée : 6 h, sans dépasser 24 h avant le créneau, jamais moins qu’une vague urgente', () => {
    expect(waveEnd(now, 'SCHEDULED', plus(7 * 24 * 60), settings)).toEqual(
      plus(360),
    );
    expect(waveEnd(now, 'SCHEDULED', plus(26 * 60), settings)).toEqual(
      plus(120),
    );
    expect(waveEnd(now, 'SCHEDULED', plus(3 * 60), settings)).toEqual(plus(10));
  });
});

describe('notifications et relance', () => {
  it('en ligne : toujours ; hors ligne : urgente sans technicien seulement', () => {
    expect(shouldNotify(true, 'NORMAL', 'A', false)).toBe(true);
    expect(shouldNotify(false, 'NORMAL', 'C', false)).toBe(false);
    expect(shouldNotify(false, 'URGENT', 'A', false)).toBe(false);
    expect(shouldNotify(false, 'URGENT', 'C', false)).toBe(true);
    expect(shouldNotify(false, 'URGENT', 'A', true)).toBe(true);
  });

  it('relance plus chère proposée une fois, au lancement de la vague C d’une urgente', () => {
    expect(shouldProposeIncrease('URGENT', 'C', false, false)).toBe(true);
    expect(shouldProposeIncrease('URGENT', 'B', false, false)).toBe(false);
    expect(shouldProposeIncrease('NORMAL', 'C', false, false)).toBe(false);
    expect(shouldProposeIncrease('URGENT', 'C', true, false)).toBe(false);
    expect(shouldProposeIncrease('URGENT', 'C', false, true)).toBe(false);
  });
});
