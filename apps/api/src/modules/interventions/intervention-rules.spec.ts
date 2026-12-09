import { describe, expect, it } from 'vitest';
import {
  canCloseWithReportOnly,
  MAX_INTERVENTION_PHOTOS,
  parisDay,
  reminderDue,
  partsSummary,
  readParts,
  technicianActions,
} from './intervention-rules.js';

describe('intervention-rules', () => {
  it('clôture avec le seul rapport : sans devis, refusé ou expiré', () => {
    expect(canCloseWithReportOnly(null)).toBe(true);
    expect(canCloseWithReportOnly('REFUSED')).toBe(true);
    expect(canCloseWithReportOnly('EXPIRED')).toBe(true);
    for (const status of [
      'SUBMITTED',
      'ACCEPTED',
      'TO_SCHEDULE',
      'SCHEDULED',
      'REOPENED',
    ])
      expect(canCloseWithReportOnly(status)).toBe(false);
  });

  it('fin possible seulement avec le compte rendu complet', () => {
    expect(
      technicianActions('STARTED', { workDone: null, backInService: null }, 0),
    ).toEqual(['save_report', 'add_photo']);
    expect(
      technicianActions(
        'STARTED',
        { workDone: 'Fait', backInService: true },
        2,
      ),
    ).toEqual(['save_report', 'add_photo', 'remove_photo', 'complete']);
    expect(
      technicianActions(
        'STARTED',
        { workDone: 'Fait', backInService: false },
        MAX_INTERVENTION_PHOTOS,
      ),
    ).toEqual(['save_report', 'remove_photo', 'complete']);
    expect(
      technicianActions(
        'COMPLETED',
        { workDone: 'Fait', backInService: true },
        1,
      ),
    ).toEqual([]);
  });

  it('pièces : relecture prudente et résumé', () => {
    const parts = readParts([
      { label: 'Résistance', reference: 'RS-3000', quantity: 1 },
      { label: 'Joint', quantity: 2.5 },
      { label: 3 },
      'texte',
    ]);
    expect(parts).toEqual([
      { label: 'Résistance', reference: 'RS-3000', quantity: 1 },
      { label: 'Joint', reference: null, quantity: 2.5 },
    ]);
    expect(partsSummary(parts)).toBe('1 x Résistance (RS-3000) ; 2,5 x Joint');
    expect(partsSummary([])).toBeNull();
    expect(readParts(null)).toEqual([]);
  });

  it('date du jour à Paris', () => {
    // 23 h 30 UTC le 31 décembre = 0 h 30 le 1er janvier à Paris
    expect(parisDay(new Date('2026-12-31T23:30:00Z')).toISOString()).toBe(
      '2027-01-01T00:00:00.000Z',
    );
  });

  it('relance 3 h après le démarrage, puis 3 h après la précédente (R22)', () => {
    const start = new Date('2026-12-08T08:00:00Z');
    expect(reminderDue(start, null, new Date('2026-12-08T10:59:00Z'))).toBe(
      false,
    );
    expect(reminderDue(start, null, new Date('2026-12-08T11:00:00Z'))).toBe(
      true,
    );
    const last = new Date('2026-12-08T11:00:00Z');
    expect(reminderDue(start, last, new Date('2026-12-08T13:00:00Z'))).toBe(
      false,
    );
    expect(reminderDue(start, last, new Date('2026-12-08T14:00:00Z'))).toBe(
      true,
    );
  });
});
