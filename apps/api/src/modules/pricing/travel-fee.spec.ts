import type { TravelFeeSetting } from '../../generated/prisma/client.js';
import { computeTravelFee, zoneOf } from './travel-fee.js';

const settings = {
  version: 1,
  currency: 'EUR',
  baseCents: 3500,
  minCents: 3500,
  maxCents: 7000,
  parisCoefficient: 100,
  innerSuburbsCoefficient: 120,
  outerSuburbsCoefficient: 140,
  urgentCoefficient: 140,
  normalCoefficient: 100,
  scheduledCoefficient: 100,
} as TravelFeeSetting;

describe('zoneOf', () => {
  it('Paris, petite couronne, grande couronne, hors zone', () => {
    expect(zoneOf('75011', 'FR')).toBe('PARIS');
    expect(zoneOf('93100', 'FR')).toBe('INNER_SUBURBS');
    expect(zoneOf('78000', 'FR')).toBe('OUTER_SUBURBS');
    expect(zoneOf('69001', 'FR')).toBeNull();
    expect(zoneOf('75011', 'BE')).toBeNull();
  });
});

describe('computeTravelFee (barème de départ : 35 à 70 €)', () => {
  it('base x zone x urgence, arrondi à l’euro', () => {
    expect(computeTravelFee(settings, 'PARIS', 'NORMAL').travel_fee_cents).toBe(
      3500,
    );
    expect(
      computeTravelFee(settings, 'INNER_SUBURBS', 'NORMAL').travel_fee_cents,
    ).toBe(4200);
    expect(computeTravelFee(settings, 'PARIS', 'URGENT').travel_fee_cents).toBe(
      4900,
    );
    // 35 x 1,4 x 1,4 = 68,60 → 69 €
    expect(
      computeTravelFee(settings, 'OUTER_SUBURBS', 'URGENT').travel_fee_cents,
    ).toBe(6900);
  });

  it('reste entre le minimum et le maximum', () => {
    const steep = {
      ...settings,
      urgentCoefficient: 300,
      outerSuburbsCoefficient: 300,
    };
    expect(
      computeTravelFee(steep, 'OUTER_SUBURBS', 'URGENT').travel_fee_cents,
    ).toBe(7000);
    const cheap = { ...settings, parisCoefficient: 50 };
    expect(computeTravelFee(cheap, 'PARIS', 'NORMAL').travel_fee_cents).toBe(
      3500,
    );
  });

  it('garde le détail du calcul', () => {
    expect(computeTravelFee(settings, 'INNER_SUBURBS', 'URGENT')).toEqual({
      settings_version: 1,
      zone: 'INNER_SUBURBS',
      urgency: 'URGENT',
      base_cents: 3500,
      zone_coefficient: 120,
      urgency_coefficient: 140,
      min_cents: 3500,
      max_cents: 7000,
      travel_fee_cents: 5900,
      currency: 'EUR',
    });
  });
});
