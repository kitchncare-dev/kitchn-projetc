import type { TechnicianDocumentType } from '../../generated/prisma/client.js';
import { computeCompliance, expiresSoon } from './compliance.js';

const today = new Date('2026-12-03T00:00:00.000Z');
const day = (offset: number) => new Date(today.getTime() + offset * 86400000);
const type = (id: string, code: string, isRequired = true) =>
  ({ id, code, isRequired, isActive: true }) as TechnicianDocumentType;
const types = [
  type('t-ins', 'INSURANCE'),
  type('t-id', 'IDENTITY'),
  type('t-opt', 'OPTIONAL', false),
];
const doc = (
  documentTypeId: string,
  expiresOn: Date | null,
  status = 'ACCEPTED',
) => ({
  documentTypeId,
  expiresOn,
  status,
});

describe('computeCompliance (R20)', () => {
  it('OK quand les justificatifs exigés sont valables, quel que soit l’état des facultatifs', () => {
    expect(
      computeCompliance(
        [doc('t-ins', day(100)), doc('t-id', null), doc('t-opt', day(-30))],
        types,
        today,
      ).status,
    ).toBe('OK');
  });

  it('prévient 3 semaines avant l’expiration', () => {
    const result = computeCompliance(
      [doc('t-ins', day(21)), doc('t-id', null)],
      types,
      today,
    );
    expect(result).toEqual({
      status: 'EXPIRING_SOON',
      deadline: day(21),
      document_types: ['INSURANCE'],
    });
    expect(
      computeCompliance(
        [doc('t-ins', day(22)), doc('t-id', null)],
        types,
        today,
      ).status,
    ).toBe('OK');
  });

  it('laisse 7 jours après l’expiration, puis bloque', () => {
    expect(
      computeCompliance(
        [doc('t-ins', day(-1)), doc('t-id', null)],
        types,
        today,
      ),
    ).toEqual({
      status: 'GRACE_PERIOD',
      deadline: day(7),
      document_types: ['INSURANCE'],
    });
    expect(
      computeCompliance(
        [doc('t-ins', day(-7)), doc('t-id', null)],
        types,
        today,
      ).status,
    ).toBe('GRACE_PERIOD');
    expect(
      computeCompliance(
        [doc('t-ins', day(-8)), doc('t-id', null)],
        types,
        today,
      ).status,
    ).toBe('BLOCKED');
  });

  it('se lève dès qu’un justificatif valable est déposé (même en attente de revue) ; un refusé ne compte pas', () => {
    expect(
      computeCompliance(
        [
          doc('t-ins', day(-30)),
          doc('t-ins', day(300), 'PENDING'),
          doc('t-id', null),
        ],
        types,
        today,
      ).status,
    ).toBe('OK');
    expect(
      computeCompliance(
        [
          doc('t-ins', day(-30)),
          doc('t-ins', day(300), 'REJECTED'),
          doc('t-id', null),
        ],
        types,
        today,
      ).status,
    ).toBe('BLOCKED');
  });

  it('signale un justificatif exigé absent sans bloquer', () => {
    expect(computeCompliance([doc('t-ins', day(100))], types, today)).toEqual({
      status: 'MISSING_DOCUMENTS',
      deadline: null,
      document_types: ['IDENTITY'],
    });
  });

  it('expiresSoon', () => {
    expect(expiresSoon(day(5), today)).toBe(true);
    expect(expiresSoon(day(-1), today)).toBe(false);
    expect(expiresSoon(null, today)).toBe(false);
  });
});
