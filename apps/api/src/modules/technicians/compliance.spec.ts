import type { TechnicianDocumentType } from '../../generated/prisma/client.js';
import { computeCompliance, deadlineStage, expiresSoon } from './compliance.js';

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

describe('deadlineStage', () => {
  const today = new Date('2027-03-10T00:00:00Z');
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

  it('suit les bornes de R20', () => {
    expect(deadlineStage(day('2027-03-31'), today)).toBe('expiring_soon');
    expect(deadlineStage(day('2027-04-01'), today)).toBeNull();
    expect(deadlineStage(day('2027-03-10'), today)).toBe('expiring_soon');
    expect(deadlineStage(day('2027-03-09'), today)).toBe('expired');
    expect(deadlineStage(day('2027-03-03'), today)).toBe('expired');
    expect(deadlineStage(day('2027-03-02'), today)).toBe('blocked');
  });

  it('cohérent avec computeCompliance', () => {
    const type = {
      id: 't',
      code: 'INSURANCE',
      isActive: true,
      isRequired: true,
    } as TechnicianDocumentType;
    for (const iso of [
      '2027-03-31',
      '2027-03-05',
      '2027-03-02',
      '2027-01-01',
    ]) {
      const stage = deadlineStage(day(iso), today);
      const status = computeCompliance(
        [{ documentTypeId: 't', status: 'ACCEPTED', expiresOn: day(iso) }],
        [type],
        today,
      ).status;
      expect(status).toBe(
        {
          expiring_soon: 'EXPIRING_SOON',
          expired: 'GRACE_PERIOD',
          blocked: 'BLOCKED',
        }[stage!],
      );
    }
  });
});
