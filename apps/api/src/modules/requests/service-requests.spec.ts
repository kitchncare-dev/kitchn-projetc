import {
  allowedActions,
  REQUEST_CANCEL,
  REQUEST_CREATE,
  REQUEST_READ,
} from './service-request.mapper.js';
import { checkSchedule } from './service-requests.service.js';

const now = new Date('2026-12-04T10:00:00.000Z');
const all = new Set([REQUEST_CREATE, REQUEST_READ, REQUEST_CANCEL]);

function errorCode(run: () => void): string | undefined {
  try {
    run();
  } catch (error) {
    return (error as { getResponse(): { code: string } }).getResponse().code;
  }
  return undefined;
}

describe('checkSchedule (R04)', () => {
  it('accepte une demande urgente ou normale sans date', () => {
    expect(() => checkSchedule('URGENT', null, now)).not.toThrow();
    expect(() => checkSchedule('NORMAL', null, now)).not.toThrow();
  });

  it('refuse une date pour une demande non planifiée', () => {
    expect(
      errorCode(() =>
        checkSchedule('NORMAL', new Date('2026-12-10T09:00:00Z'), now),
      ),
    ).toBe('scheduled_for_not_allowed');
  });

  it('exige une date future pour une demande planifiée', () => {
    expect(errorCode(() => checkSchedule('SCHEDULED', null, now))).toBe(
      'scheduled_for_required',
    );
    expect(errorCode(() => checkSchedule('SCHEDULED', now, now))).toBe(
      'scheduled_for_in_past',
    );
    expect(() =>
      checkSchedule('SCHEDULED', new Date('2026-12-04T10:01:00Z'), now),
    ).not.toThrow();
  });
});

describe('allowedActions', () => {
  it('brouillon : modifier, joindre, envoyer, annuler, supprimer', () => {
    expect(allowedActions('DRAFT', null, all, false)).toEqual([
      'update',
      'add_attachment',
      'submit',
      'cancel',
      'delete',
    ]);
  });

  it('sans technicien : annuler, relancer, supprimer', () => {
    expect(allowedActions('NO_TECHNICIAN', null, all, false)).toEqual([
      'cancel',
      'relaunch',
      'delete',
    ]);
    expect(
      allowedActions(
        'NO_TECHNICIAN',
        null,
        new Set([REQUEST_READ, REQUEST_CANCEL]),
        false,
      ),
    ).toEqual(['cancel', 'delete']);
  });

  it('envoyée : annuler seulement ; annulée : rien', () => {
    expect(allowedActions('SUBMITTED', null, all, false)).toEqual(['cancel']);
    expect(allowedActions('CANCELLED', null, all, false)).toEqual([]);
  });

  it('suit les permissions et l’organisation suspendue', () => {
    expect(
      allowedActions('DRAFT', null, new Set([REQUEST_READ]), false),
    ).toEqual([]);
    expect(
      allowedActions(
        'DRAFT',
        null,
        new Set([REQUEST_READ, REQUEST_CANCEL]),
        false,
      ),
    ).toEqual(['cancel', 'delete']);
    expect(allowedActions('DRAFT', null, all, true)).toEqual([]);
  });
});
