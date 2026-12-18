import {
  MIN_WAVE_MINUTES,
  nextZone,
  technicianFee,
  zoneReached,
  shouldNotify,
  shouldProposeIncrease,
  waveEnd,
  zoneForDistance,
  parisHalfDay,
  scheduleConflict,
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
  it('notifié seulement en ligne, quand la vague atteint sa zone', () => {
    expect(shouldNotify(true, 'A', 'A')).toBe(true);
    expect(shouldNotify(true, 'B', 'A')).toBe(false);
    expect(shouldNotify(true, 'B', 'C')).toBe(true);
    expect(shouldNotify(true, null, 'A')).toBe(true);
    expect(shouldNotify(false, 'A', 'C')).toBe(false);
    expect(zoneReached('C', 'B')).toBe(false);
  });

  it('favori du restaurateur : prévenu dès la première vague, s’il est en ligne', () => {
    expect(shouldNotify(true, 'C', 'A', true)).toBe(true);
    expect(shouldNotify(true, 'C', 'A', false)).toBe(false);
    expect(shouldNotify(false, 'A', 'A', true)).toBe(false);
  });

  it('relance plus chère proposée une fois, au lancement de la vague C d’une urgente', () => {
    expect(shouldProposeIncrease('URGENT', 'C', false, false)).toBe(true);
    expect(shouldProposeIncrease('URGENT', 'B', false, false)).toBe(false);
    expect(shouldProposeIncrease('NORMAL', 'C', false, false)).toBe(false);
    expect(shouldProposeIncrease('URGENT', 'C', true, false)).toBe(false);
    expect(shouldProposeIncrease('URGENT', 'C', false, true)).toBe(false);
  });
});

describe('durée minimale et part du technicien', () => {
  it('une vague dure au moins 10 min', () => {
    expect(MIN_WAVE_MINUTES).toBe(10);
    expect(
      waveEnd(now, 'URGENT', null, { ...settings, urgentWaveMinutes: 3 }),
    ).toEqual(plus(10));
  });

  it('frais moins la commission, arrondis au centime', () => {
    expect(technicianFee(4900, 0)).toBe(4900);
    expect(technicianFee(4900, 15)).toBe(4165);
    expect(technicianFee(4999, 12)).toBe(4399);
    expect(technicianFee(4900, 100)).toBe(0);
  });
});

describe('planning du technicien (R08, R09)', () => {
  // 2026-12-15 en hiver : Paris = UTC + 1
  const paris = (iso: string) => new Date(`${iso}+01:00`);

  it('demi-journées en heure de Paris : matin avant 13 h', () => {
    expect(parisHalfDay(paris('2026-12-15T12:59:00'))).toBe('2026-12-15:AM');
    expect(parisHalfDay(paris('2026-12-15T13:00:00'))).toBe('2026-12-15:PM');
    expect(parisHalfDay(paris('2026-12-15T00:30:00'))).toBe('2026-12-15:AM');
  });

  it('planifiée : une seule par demi-journée', () => {
    const planned = [paris('2026-12-15T09:00:00')];
    const now = paris('2026-12-10T10:00:00');
    const at = (iso: string) => ({
      urgency: 'SCHEDULED',
      scheduledFor: paris(iso),
    });
    expect(scheduleConflict(at('2026-12-15T11:30:00'), planned, now)).toBe(
      true,
    );
    expect(scheduleConflict(at('2026-12-15T14:00:00'), planned, now)).toBe(
      false,
    );
    expect(scheduleConflict(at('2026-12-16T09:00:00'), planned, now)).toBe(
      false,
    );
  });

  it('immédiate : pas dans les 90 min avant une planifiée, ni avant sa clôture', () => {
    const planned = [paris('2026-12-15T14:00:00')];
    const urgent = { urgency: 'URGENT', scheduledFor: null };
    expect(
      scheduleConflict(urgent, planned, paris('2026-12-15T12:29:00')),
    ).toBe(false);
    expect(
      scheduleConflict(urgent, planned, paris('2026-12-15T12:30:00')),
    ).toBe(true);
    expect(
      scheduleConflict(urgent, planned, paris('2026-12-15T16:00:00')),
    ).toBe(true);
    expect(scheduleConflict(urgent, [], paris('2026-12-15T16:00:00'))).toBe(
      false,
    );
  });
});
