import { describe, expect, it } from 'vitest';
import { deadlineNotices } from './quotes.service.js';

type Row = Parameters<typeof deadlineNotices>[0];

/** Seuls les champs lus par les messages d'échéance sont fournis. */
function quote(slots: unknown[]): Row {
  return {
    id: 'q1',
    serviceRequestId: 'r1',
    assignmentId: 'a1',
    currentVersion: 1,
    requestedBy: { id: 'client' },
    technicianUser: { id: 'technicien' },
    versions: [{ slots }],
  } as unknown as Row;
}

const technicianMail = (slots: unknown[]) =>
  deadlineNotices(quote(slots), {
    from: 'SUBMITTED',
    to: 'TO_SCHEDULE',
    schedulingDeadline: new Date('2026-12-27T15:00:00Z'),
  }).find((n) => n.input.link?.startsWith('/technicien/'))?.input.email;

describe('devis passé « à planifier » faute de réponse', () => {
  it('sans créneau : e-mail au technicien, seul à pouvoir débloquer la suite', () => {
    expect(technicianMail([])).toBe(true);
  });

  it('avec des créneaux : au client de choisir, pas d’e-mail au technicien', () => {
    expect(technicianMail([{ id: 's1' }])).toBe(false);
  });
});
