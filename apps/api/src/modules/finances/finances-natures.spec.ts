import { describe, expect, it } from 'vitest';
import { natures } from './finances.service.js';

describe('répartition TTC d’un devis par nature', () => {
  it('au prorata du HT, somme exacte', () => {
    const lines = [
      { kind: 'PART' as const, totalCents: 10_000 },
      { kind: 'LABOR' as const, totalCents: 5_000 },
      { kind: 'PART' as const, totalCents: 333 },
    ];
    const r = natures(lines, 18_400);
    expect(r.PART + r.LABOR + r.OTHER).toBe(18_400);
    expect(r.LABOR).toBe(Math.round((18_400 * 5_000) / 15_333));
  });
  it('sans ligne : tout en « autre »', () => {
    expect(natures([], 1_000)).toEqual({ PART: 0, LABOR: 0, OTHER: 1_000 });
  });
});
