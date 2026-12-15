import {
  allowedActions,
  REQUEST_CANCEL,
  REQUEST_CREATE,
  REQUEST_READ,
  technicianLate,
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
      checkSchedule('SCHEDULED', new Date(now.getTime() + 25 * 3_600_000), now),
    ).not.toThrow();
  });

  it('planifiée : au moins 24 h à l’avance, au plus 30 jours (R04)', () => {
    const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
    expect(errorCode(() => checkSchedule('SCHEDULED', at(23), now))).toBe(
      'scheduled_for_too_soon',
    );
    expect(() => checkSchedule('SCHEDULED', at(24), now)).not.toThrow();
    expect(() => checkSchedule('SCHEDULED', at(30 * 24), now)).not.toThrow();
    expect(
      errorCode(() => checkSchedule('SCHEDULED', at(30 * 24 + 1), now)),
    ).toBe('scheduled_for_too_far');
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

  it('technicien en retard (R24) : annulation sans frais, sinon rien', () => {
    expect(allowedActions('ASSIGNED', null, all, false)).toEqual([]);
    expect(allowedActions('ASSIGNED', null, all, false, true)).toEqual([
      'cancel',
    ]);
    expect(
      allowedActions('ASSIGNED', null, new Set([REQUEST_READ]), false, true),
    ).toEqual([]);
    const active = {
      status: 'ACTIVE',
      arrivedAt: null,
      expectedArrivalAt: new Date(now.getTime() + 60_000),
      lateSince: null,
    };
    expect(technicianLate(active, now)).toBe(false);
    expect(technicianLate({ ...active, expectedArrivalAt: now }, now)).toBe(
      true,
    );
    // Arrivée recalculée après un retard : l'annulation sans frais reste acquise
    expect(technicianLate({ ...active, lateSince: now }, now)).toBe(true);
    expect(
      technicianLate({ ...active, lateSince: now, arrivedAt: now }, now),
    ).toBe(false);
    expect(technicianLate(undefined, now)).toBe(false);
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
