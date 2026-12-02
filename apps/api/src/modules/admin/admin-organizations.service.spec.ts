import type { PrismaService } from '../../core/database/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { EstablishmentsService } from '../organizations/establishments.service.js';
import type { OrganizationsService } from '../organizations/organizations.service.js';
import { AdminOrganizationsService } from './admin-organizations.service.js';

function setup(updated: boolean) {
  const record = vi.fn();
  const service = new AdminOrganizationsService(
    {
      client: { $transaction: (fn: (t: object) => unknown) => fn({}) },
    } as unknown as PrismaService,
    {
      getById: vi.fn().mockResolvedValue({ id: 'org-1' }),
      setSuspension: vi.fn().mockResolvedValue(updated),
    } as unknown as OrganizationsService,
    {} as unknown as EstablishmentsService,
    { record } as unknown as AuditService,
  );
  vi.spyOn(service, 'detail').mockResolvedValue(
    {} as Awaited<ReturnType<AdminOrganizationsService['detail']>>,
  );
  return { service, record };
}

describe('AdminOrganizationsService', () => {
  it('audite la suspension avec motif et organisation', async () => {
    const { service, record } = setup(true);
    await service.suspend('admin-1', 'org-1', 'Impayés');
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'organization.suspended',
        organizationId: 'org-1',
        actorUserId: 'admin-1',
        reason: 'Impayés',
      }),
      {},
    );
  });

  it('refuse une double suspension sans auditer', async () => {
    const { service, record } = setup(false);
    await expect(
      service.suspend('admin-1', 'org-1', 'Impayés'),
    ).rejects.toMatchObject({
      response: { code: 'organization_already_suspended' },
    });
    expect(record).not.toHaveBeenCalled();
  });

  it('refuse de réactiver une organisation non suspendue', async () => {
    const { service, record } = setup(false);
    await expect(
      service.reactivate('admin-1', 'org-1', 'Motif'),
    ).rejects.toMatchObject({
      response: { code: 'organization_not_suspended' },
    });
    expect(record).not.toHaveBeenCalled();
  });
});
