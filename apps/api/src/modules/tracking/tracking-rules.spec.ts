import { describe, expect, it } from 'vitest';
import {
  trackingFingerprint,
  trackingPace,
  type TrackingState,
} from './tracking-rules.js';

const now = new Date('2027-01-15T10:00:00Z');
const at = new Date('2027-01-15T09:00:00Z');
const state = (change: Partial<TrackingState> = {}): TrackingState => ({
  status: 'ASSIGNED',
  actions: [],
  priceIncreaseStatus: null,
  scheduledFor: null,
  round: null,
  assignment: {
    id: 'a',
    travelStartedAt: null,
    arrivedAt: null,
    diagnosisId: null,
    quote: null,
    intervention: null,
  },
  ...change,
});
const assigned = (change: Partial<NonNullable<TrackingState['assignment']>>) =>
  state({ assignment: { ...state().assignment!, ...change } });

describe('trackingFingerprint', () => {
  it('change à chaque étape visible, et seulement là', () => {
    const steps = [
      state({ status: 'SUBMITTED', assignment: null }),
      state({
        status: 'SUBMITTED',
        assignment: null,
        round: { number: 2, endsAt: now },
      }),
      state(),
      state({ actions: ['cancel'] }),
      assigned({ travelStartedAt: at }),
      assigned({ travelStartedAt: at, arrivedAt: at }),
      assigned({ diagnosisId: 'd' }),
      assigned({
        diagnosisId: 'd',
        quote: { status: 'SUBMITTED', version: 1 },
      }),
      assigned({
        diagnosisId: 'd',
        quote: { status: 'SUBMITTED', version: 2 },
      }),
      assigned({ intervention: { startedAt: at, completedAt: null } }),
      assigned({ intervention: { startedAt: at, completedAt: now } }),
    ].map(trackingFingerprint);
    expect(new Set(steps).size).toBe(steps.length);
    expect(trackingFingerprint(state())).toBe(trackingFingerprint(state()));
  });
});

describe('trackingPace', () => {
  it('court quand le délai compte, lent sinon', () => {
    const pace = (value: TrackingState) => trackingPace(value, now);
    expect(pace(state({ status: 'SUBMITTED', assignment: null }))).toBe(
      'SEARCH',
    );
    expect(pace(state())).toBe('ACTIVE');
    expect(pace(assigned({ quote: { status: 'SUBMITTED', version: 1 } }))).toBe(
      'ACTIVE',
    );
    expect(pace(assigned({ quote: { status: 'SCHEDULED', version: 1 } }))).toBe(
      'IDLE',
    );
    expect(
      pace(assigned({ intervention: { startedAt: at, completedAt: null } })),
    ).toBe('IDLE');
    expect(pace(state({ status: 'NO_TECHNICIAN', assignment: null }))).toBe(
      'IDLE',
    );
    expect(pace(state({ status: 'COMPLETED' }))).toBe('FINAL');
  });

  it('rendez-vous planifié : guetté une heure avant, ou dès le départ', () => {
    const tomorrow = new Date('2027-01-16T10:00:00Z');
    expect(trackingPace(state({ scheduledFor: tomorrow }), now)).toBe('IDLE');
    expect(
      trackingPace(
        state({ scheduledFor: new Date('2027-01-15T10:30:00Z') }),
        now,
      ),
    ).toBe('ACTIVE');
    expect(
      trackingPace(
        {
          ...assigned({ travelStartedAt: at }),
          scheduledFor: tomorrow,
        },
        now,
      ),
    ).toBe('ACTIVE');
  });
});
