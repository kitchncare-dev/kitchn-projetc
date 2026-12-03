import type { PrismaService } from '../../core/database/prisma.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import type { EquipmentService } from './equipment.service.js';
import { EquipmentHistoryService } from './history.service.js';

const access = {
  permissions: new Set(['equipment.read', 'equipment.manage']),
} as unknown as OrganizationAccess;
const today = new Date('2026-12-03T10:00:00.000Z');

function setup(options: { archived?: boolean; source?: string } = {}) {
  const create = vi.fn();
  const updateMany = vi.fn();
  const prisma = {
    client: {
      equipmentHistoryEntry: {
        create,
        updateMany,
        findFirst: vi
          .fn()
          .mockResolvedValue({
            id: 'e-1',
            source: options.source ?? 'DECLARED',
            kind: 'REPAIR',
          }),
      },
      equipmentDocument: { findFirst: vi.fn().mockResolvedValue(null) },
      $transaction: (fn: (tx: object) => unknown) =>
        fn({ equipmentHistoryEntry: { create, updateMany } }),
    },
  } as unknown as PrismaService;
  const equipment = {
    find: vi.fn().mockResolvedValue({
      id: 'eq-1',
      organizationId: 'org-1',
      archivedAt: options.archived ? new Date() : null,
    }),
    addEvent: vi.fn(),
  } as unknown as EquipmentService;
  return {
    service: new EquipmentHistoryService(prisma, equipment),
    create,
    updateMany,
  };
}

const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (error: { response?: { code?: string } }) => error.response?.code,
  );

describe('EquipmentHistoryService.declare', () => {
  it('refuse une date future, une précision sans date, un document d’un autre équipement', async () => {
    const { service, create } = setup();
    expect(
      await code(
        service.declare(
          access,
          'eq-1',
          { kind: 'BREAKDOWN', description: 'x', occurred_on: '2027-01-01' },
          'u',
          today,
        ),
      ),
    ).toBe('occurred_on_in_future');
    expect(
      await code(
        service.declare(
          access,
          'eq-1',
          {
            kind: 'BREAKDOWN',
            description: 'x',
            occurred_on_precision: 'YEAR',
          },
          'u',
          today,
        ),
      ),
    ).toBe('occurred_on_precision_without_date');
    expect(
      await code(
        service.declare(
          access,
          'eq-1',
          {
            kind: 'REPAIR',
            description: 'x',
            document_id: '11111111-1111-4111-8111-111111111111',
          },
          'u',
          today,
        ),
      ),
    ).toBe('unknown_document');
    expect(create).not.toHaveBeenCalled();
  });

  it('refuse un ajout sur un équipement archivé', async () => {
    const { service, create } = setup({ archived: true });
    expect(
      await code(
        service.declare(
          access,
          'eq-1',
          { kind: 'OTHER', description: 'x' },
          'u',
          today,
        ),
      ),
    ).toBe('equipment_archived');
    expect(create).not.toHaveBeenCalled();
  });

  it('ramène une date approximative à l’année', async () => {
    const { service, create } = setup();
    create.mockResolvedValue({
      id: 'e-1',
      equipmentId: 'eq-1',
      source: 'DECLARED',
      kind: 'BREAKDOWN',
      occurredOn: new Date('2021-01-01T00:00:00.000Z'),
      occurredOnPrecision: 'YEAR',
      description: 'x',
      replacedParts: null,
      document: null,
      withdrawnAt: null,
      withdrawalReason: null,
      createdById: 'u',
      createdAt: today,
    });
    await service.declare(
      access,
      'eq-1',
      {
        kind: 'BREAKDOWN',
        description: 'x',
        occurred_on: '2021-06-15',
        occurred_on_precision: 'YEAR',
      },
      'u',
      today,
    );
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          occurredOn: new Date('2021-01-01T00:00:00.000Z'),
          occurredOnPrecision: 'YEAR',
          source: 'DECLARED',
        }),
      }),
    );
  });
});

describe('EquipmentHistoryService.withdraw', () => {
  it('ne retire jamais une entrée vérifiée', async () => {
    const { service, updateMany } = setup({ source: 'VERIFIED' });
    expect(
      await code(service.withdraw(access, 'eq-1', 'e-1', 'motif', 'u')),
    ).toBe('verified_entry_locked');
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('refuse un second retrait', async () => {
    const { service, updateMany } = setup();
    updateMany.mockResolvedValue({ count: 0 });
    expect(
      await code(service.withdraw(access, 'eq-1', 'e-1', 'motif', 'u')),
    ).toBe('history_entry_already_withdrawn');
  });
});
