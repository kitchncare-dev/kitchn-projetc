import { describe, expect, it } from 'vitest';
import {
  ongoingStep,
  stepNeedsDecision,
  type OngoingState,
} from './ongoing-rules.js';

const now = new Date('2027-01-15T10:00:00Z');
const since = new Date('2027-01-15T06:00:00Z');
const later = new Date('2027-01-15T10:10:00Z');
const before = new Date('2027-01-15T09:00:00Z');
const base: OngoingState = {
  scheduledFor: null,
  travelStartedAt: null,
  arrivalConfirmedAt: null,
  diagnosed: false,
  quote: null,
  repairStarted: false,
};
const step = (change: Partial<OngoingState>) =>
  ongoingStep({ ...base, ...change }, now, since);
const quote = (
  status: string,
  change: Partial<NonNullable<OngoingState['quote']>> = {},
) => ({
  diagnosed: true,
  arrivalConfirmedAt: before,
  quote: {
    status,
    decisionDeadline: later,
    hasSlots: false,
    slotEndsAt: null,
    ...change,
  },
});

describe('ongoingStep', () => {
  it('suit le déroulé, de l’acceptation à la réparation', () => {
    expect(step({})).toBe('TECHNICIAN_FOUND');
    expect(step({ travelStartedAt: before })).toBe('ON_THE_WAY');
    expect(step({ travelStartedAt: before, arrivalConfirmedAt: before })).toBe(
      'ON_SITE',
    );
    expect(step({ arrivalConfirmedAt: before, diagnosed: true })).toBe(
      'DIAGNOSED',
    );
    expect(step(quote('SUBMITTED'))).toBe('QUOTE_TO_DECIDE');
    expect(step(quote('ACCEPTED'))).toBe('REPAIR_ACCEPTED');
    expect(step({ ...quote('ACCEPTED'), repairStarted: true })).toBe(
      'REPAIRING',
    );
  });

  it('demande planifiée : dans le planning jusqu’au départ du technicien', () => {
    expect(step({ scheduledFor: later })).toBeNull();
    expect(step({ scheduledFor: later, travelStartedAt: before })).toBe(
      'ON_THE_WAY',
    );
    // Date passée depuis plus de 4 h : sortie du planning, elle revient ici
    expect(step({ scheduledFor: new Date('2027-01-15T05:00:00Z') })).toBe(
      'TECHNICIAN_FOUND',
    );
  });

  it('devis à planifier : au restaurateur s’il y a des créneaux, sinon au technicien', () => {
    expect(step(quote('TO_SCHEDULE', { hasSlots: true }))).toBe(
      'SLOT_TO_CHOOSE',
    );
    expect(step(quote('TO_SCHEDULE'))).toBe('AWAITING_TECHNICIAN');
    expect(
      step(quote('SUBMITTED', { decisionDeadline: before, hasSlots: true })),
    ).toBe('SLOT_TO_CHOOSE');
    expect(step(quote('SUBMITTED', { decisionDeadline: before }))).toBe(
      'AWAITING_TECHNICIAN',
    );
  });

  it('réparation planifiée : dans le planning, puis à démarrer une fois le créneau passé', () => {
    expect(step(quote('SCHEDULED', { slotEndsAt: later }))).toBeNull();
    expect(step(quote('SCHEDULED', { slotEndsAt: before }))).toBe(
      'REPAIR_TO_START',
    );
  });

  it('devis refusé ou expiré : plus en cours', () => {
    expect(step(quote('REFUSED'))).toBeNull();
    expect(step(quote('EXPIRED'))).toBeNull();
  });

  it('seuls le devis et le créneau attendent le restaurateur', () => {
    expect(stepNeedsDecision('QUOTE_TO_DECIDE')).toBe(true);
    expect(stepNeedsDecision('SLOT_TO_CHOOSE')).toBe(true);
    expect(stepNeedsDecision('ON_THE_WAY')).toBe(false);
  });
});
