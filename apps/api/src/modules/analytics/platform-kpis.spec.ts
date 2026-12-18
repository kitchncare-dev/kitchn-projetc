import { describe, expect, it } from 'vitest';
import {
  count,
  nullableNumber,
  ratio,
  toNowKpis,
  toPeriodKpis,
  type PlatformKpisRow,
} from './platform-kpis.js';

const decimal = (value: string) => ({ toString: () => value });

const empty: PlatformKpisRow = {
  requests_submitted: 0,
  requests_urgent: 0,
  requests_searching: 0,
  requests_assigned: 0,
  requests_completed: 0,
  requests_cancelled: 0,
  requests_no_technician: 0,
  median_acceptance_minutes: null,
  median_arrival_minutes: null,
  median_closure_minutes: null,
  travel_count: 0,
  travel_amount_cents: 0n,
  travel_technician_cents: 0n,
  repairs_count: 0,
  repairs_amount_cents: 0n,
  quotes_accepted: 0,
  quotes_declined: 0,
  reviews_count: 0,
  punctuality_average: null,
  competence_average: null,
  technicians_active: 0,
  technician_signups: 0,
  customer_signups: 0,
  technicians_verified: 0,
  technicians_online: 0,
  dossiers_to_review: 0,
  requests_searching_now: 0,
};

describe('indicateurs de la plateforme', () => {
  it('convertit bigint et numeric, garde null pour une médiane absente', () => {
    expect(count(12n)).toBe(12);
    expect(count(null)).toBe(0);
    expect(nullableNumber(decimal('4.50'))).toBe(4.5);
    expect(nullableNumber(null)).toBeNull();
  });

  it('ne divise jamais par zéro', () => {
    expect(ratio(0, 0)).toBeNull();
    expect(ratio(2, 3)).toBe(0.667);
    const kpis = toPeriodKpis(empty);
    expect(kpis.quality.quote_acceptance_rate).toBeNull();
    expect(kpis.amounts.average_repair_cents).toBeNull();
    expect(kpis.delays).toEqual({
      acceptance_minutes: null,
      arrival_minutes: null,
      closure_minutes: null,
    });
  });

  it('calcule commission, panier moyen, total et taux d’acceptation', () => {
    const kpis = toPeriodKpis({
      ...empty,
      travel_count: 2,
      travel_amount_cents: 9000n,
      travel_technician_cents: 8100n,
      repairs_count: 3,
      repairs_amount_cents: 100000n,
      quotes_accepted: 3,
      quotes_declined: 1,
      median_acceptance_minutes: decimal('12.5'),
    });
    expect(kpis.amounts).toMatchObject({
      commission_cents: 900,
      average_repair_cents: 33333,
      total_cents: 109000,
    });
    expect(kpis.quality.quote_acceptance_rate).toBe(0.75);
    expect(kpis.delays.acceptance_minutes).toBe(12.5);
  });

  it('sépare l’état actuel de la période', () => {
    expect(
      toNowKpis({ ...empty, technicians_online: 4, requests_searching_now: 2 }),
    ).toEqual({
      technicians_verified: 0,
      technicians_online: 4,
      dossiers_to_review: 0,
      requests_searching: 2,
    });
  });
});
