import { describe, expect, it } from 'vitest';
import {
  currentParisMonth,
  isFinanceMonth,
  monthRange,
  previousMonth,
} from './finance-period.js';
import { pageMonths } from './finances.service.js';

describe('mois comptable (heure de Paris)', () => {
  it('bornes en hiver et en été', () => {
    expect(monthRange('2026-01')).toEqual({
      from: new Date('2025-12-31T23:00:00Z'),
      to: new Date('2026-01-31T23:00:00Z'),
    });
    // Mars : passage à l'heure d'été le dernier dimanche
    expect(monthRange('2026-03')).toEqual({
      from: new Date('2026-02-28T23:00:00Z'),
      to: new Date('2026-03-31T22:00:00Z'),
    });
    expect(monthRange('2026-12').to).toEqual(new Date('2026-12-31T23:00:00Z'));
  });

  it('mois en cours à Paris, mois précédent, format', () => {
    expect(currentParisMonth(new Date('2026-11-30T23:30:00Z'))).toBe('2026-12');
    expect(previousMonth('2026-01')).toBe('2025-12');
    expect(previousMonth('2026-10')).toBe('2026-09');
    expect(isFinanceMonth('2026-12')).toBe(true);
    expect(isFinanceMonth('2026-13')).toBe(false);
    expect(() => monthRange('2026-1')).toThrow();
  });
});

describe('page d’historique', () => {
  it('remonte de `limit` mois sans dépasser le premier mois d’activité', () => {
    expect(pageMonths('2026-12', '2026-01', 3)).toEqual([
      '2026-12',
      '2026-11',
      '2026-10',
    ]);
    expect(pageMonths('2026-02', '2025-12', 6)).toEqual([
      '2026-02',
      '2026-01',
      '2025-12',
    ]);
    expect(pageMonths('2025-11', '2025-12', 6)).toEqual([]);
  });
});
