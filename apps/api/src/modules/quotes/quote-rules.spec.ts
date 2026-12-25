import {
  customerActions,
  deadlineSteps,
  lineTotal,
  quoteTotals,
  slotsProblem,
  technicianActions,
} from './quote-rules.js';

const at = (hours: number, minutes = 0) =>
  new Date(Date.UTC(2026, 11, 4, 10 + hours, minutes));

describe('totaux du devis', () => {
  it('calcule chaque ligne au centime (quantités à deux décimales)', () => {
    expect(
      lineTotal({ quantity: 1.5, unit_price_cents: 6000, vat_rate_bp: 2000 }),
    ).toBe(9000);
    // 0,1 + 0,2 : pas d'erreur d'arrondi binaire
    expect(
      lineTotal({ quantity: 0.3, unit_price_cents: 333, vat_rate_bp: 0 }),
    ).toBe(100);
  });

  it('additionne hors taxes, TVA ligne par ligne, et TTC', () => {
    expect(
      quoteTotals([
        { quantity: 1, unit_price_cents: 12_550, vat_rate_bp: 2000 },
        { quantity: 1.5, unit_price_cents: 6000, vat_rate_bp: 2000 },
        { quantity: 2, unit_price_cents: 1000, vat_rate_bp: 0 },
      ]),
    ).toEqual({ subtotal_cents: 23_550, vat_cents: 4310, total_cents: 27_860 });
  });
});

describe('créneaux proposés', () => {
  const now = at(0);
  it('accepte des créneaux futurs et raisonnables', () => {
    expect(
      slotsProblem(
        [
          { starts_at: at(24), ends_at: at(26) },
          { starts_at: at(48), ends_at: at(50) },
        ],
        now,
      ),
    ).toBeNull();
  });

  it('refuse un créneau passé, inversé, trop long ou en double', () => {
    expect(slotsProblem([{ starts_at: at(-1), ends_at: at(1) }], now)).toMatch(
      /futur/,
    );
    expect(slotsProblem([{ starts_at: at(3), ends_at: at(2) }], now)).toMatch(
      /finir après/,
    );
    expect(slotsProblem([{ starts_at: at(3), ends_at: at(16) }], now)).toMatch(
      /12 h/,
    );
    expect(
      slotsProblem(
        [
          { starts_at: at(3), ends_at: at(4) },
          { starts_at: at(3), ends_at: at(5) },
        ],
        now,
      ),
    ).toMatch(/même heure/);
  });
});

describe('délais du devis (R05)', () => {
  const submitted = {
    status: 'SUBMITTED' as const,
    decisionDeadline: at(0, 15),
    schedulingDeadline: null,
  };

  it('rien avant la fin du délai de choix', () => {
    expect(deadlineSteps(submitted, 48, at(0, 14))).toEqual([]);
  });

  it('sans réponse en 15 minutes : à planifier, 48 h depuis la fin du délai', () => {
    expect(deadlineSteps(submitted, 48, at(0, 15))).toEqual([
      { from: 'SUBMITTED', to: 'TO_SCHEDULE', schedulingDeadline: at(48, 15) },
    ]);
  });

  it('sans créneau ni refus en 48 h : expiré (les deux étapes si le passage est tardif)', () => {
    expect(deadlineSteps(submitted, 48, at(49))).toEqual([
      { from: 'SUBMITTED', to: 'TO_SCHEDULE', schedulingDeadline: at(48, 15) },
      { from: 'TO_SCHEDULE', to: 'EXPIRED', schedulingDeadline: at(48, 15) },
    ]);
    expect(
      deadlineSteps(
        {
          status: 'TO_SCHEDULE',
          decisionDeadline: at(0, 15),
          schedulingDeadline: at(10),
        },
        48,
        at(10),
      ),
    ).toEqual([
      { from: 'TO_SCHEDULE', to: 'EXPIRED', schedulingDeadline: at(10) },
    ]);
  });

  it('ne touche pas un devis décidé', () => {
    for (const status of [
      'ACCEPTED',
      'SCHEDULED',
      'REFUSED',
      'EXPIRED',
      'REOPENED',
    ] as const)
      expect(
        deadlineSteps(
          { status, decisionDeadline: at(0), schedulingDeadline: at(1) },
          48,
          at(100),
        ),
      ).toEqual([]);
  });
});

describe('actions permises', () => {
  it('restaurateur', () => {
    expect(customerActions('SUBMITTED', true)).toEqual([
      'accept',
      'schedule',
      'refuse',
    ]);
    expect(customerActions('SUBMITTED', false)).toEqual(['schedule', 'refuse']);
    expect(customerActions('TO_SCHEDULE', true)).toEqual([
      'choose_slot',
      'propose_slot',
      'refuse',
    ]);
    expect(customerActions('TO_SCHEDULE', true, false)).toEqual([
      'propose_slot',
      'refuse',
    ]);
    // R22 : un devis expiré clôt la demande pour de bon, plus de réouverture
    expect(customerActions('EXPIRED', true)).toEqual([]);
    expect(customerActions('ACCEPTED', true)).toEqual([]);
  });

  it('technicien : nouvelle version d’un devis rouvert', () => {
    expect(technicianActions('REOPENED')).toEqual(['revise']);
    expect(technicianActions('TO_SCHEDULE')).toEqual([]);
  });

  it('technicien : créneau proposé par le restaurateur', () => {
    expect(technicianActions('TO_SCHEDULE', true, 'pending')).toEqual([
      'accept_slot',
      'propose_slots',
    ]);
    // Passé sans réponse : il ne peut plus que proposer les siens
    expect(technicianActions('TO_SCHEDULE', false, 'past')).toEqual([
      'propose_slots',
    ]);
    expect(technicianActions('SCHEDULED', true, 'pending')).toEqual([]);
  });
});
