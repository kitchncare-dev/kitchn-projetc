import { normalizeWeeklyHours } from './weekly-hours.js';

describe('normalizeWeeklyHours', () => {
  it('trie les créneaux et accepte une fin à minuit (24:00)', () => {
    expect(
      normalizeWeeklyHours([
        { weekday: 2, start: '14:00', end: '18:00' },
        { weekday: 1, start: '20:00', end: '24:00' },
        { weekday: 2, start: '08:00', end: '12:00' },
      ]),
    ).toEqual({
      slots: [
        { weekday: 1, start: '20:00', end: '24:00' },
        { weekday: 2, start: '08:00', end: '12:00' },
        { weekday: 2, start: '14:00', end: '18:00' },
      ],
    });
    expect(normalizeWeeklyHours([])).toEqual({ slots: [] });
  });

  it('refuse un jour, une heure ou un ordre invalide', () => {
    for (const slot of [
      { weekday: 0, start: '08:00', end: '12:00' },
      { weekday: 8, start: '08:00', end: '12:00' },
      { weekday: 1, start: '8:00', end: '12:00' },
      { weekday: 1, start: '24:00', end: '24:00' },
      { weekday: 1, start: '12:00', end: '12:00' },
      { weekday: 1, start: '14:00', end: '12:00' },
      { weekday: 1, start: '08:00', end: '25:00' },
    ])
      expect(normalizeWeeklyHours([slot])).toHaveProperty('errors');
  });

  it('refuse les chevauchements dans une journée, pas entre deux jours', () => {
    expect(
      normalizeWeeklyHours([
        { weekday: 3, start: '08:00', end: '12:00' },
        { weekday: 3, start: '11:30', end: '14:00' },
      ]),
    ).toHaveProperty('errors');
    expect(
      normalizeWeeklyHours([
        { weekday: 3, start: '08:00', end: '12:00' },
        { weekday: 3, start: '12:00', end: '14:00' },
        { weekday: 4, start: '08:00', end: '12:00' },
      ]),
    ).toHaveProperty('slots');
  });

  it('au plus 21 créneaux', () => {
    const slots = Array.from({ length: 22 }, (_, index) => ({
      weekday: (index % 7) + 1,
      start: `0${index % 3}:00`.slice(-5),
      end: `0${(index % 3) + 1}:00`.slice(-5),
    }));
    expect(normalizeWeeklyHours(slots)).toHaveProperty('errors');
  });
});
