import type { PrismaService } from '../../core/database/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthService } from '../auth/auth.service.js';
import type { OrganizationsService } from '../organizations/organizations.service.js';
import type { PermissionsService } from '../permissions/permissions.service.js';
import type { UsersService } from '../users/users.service.js';
import { AdminUsersService } from './admin-users.service.js';

function setup(options: { lastSuperAdmin?: boolean; updated?: boolean }) {
  const tx = {};
  const record = vi.fn();
  const revokeAllSessions = vi.fn().mockResolvedValue(2);
  const setSuspension = vi.fn().mockResolvedValue(options.updated ?? true);
  const service = new AdminUsersService(
    {
      client: { $transaction: (fn: (t: object) => unknown) => fn(tx) },
    } as unknown as PrismaService,
    {
      getById: vi.fn().mockResolvedValue({ id: 'user-1' }),
      setSuspension,
    } as unknown as UsersService,
    { revokeAllSessions } as unknown as AuthService,
    {
      isLastActiveSuperAdmin: vi
        .fn()
        .mockResolvedValue(options.lastSuperAdmin ?? false),
    } as unknown as PermissionsService,
    {} as unknown as OrganizationsService,
    { record } as unknown as AuditService,
  );
  vi.spyOn(service, 'detail').mockResolvedValue(
    {} as Awaited<ReturnType<AdminUsersService['detail']>>,
  );
  return { service, record, revokeAllSessions, setSuspension };
}

describe('AdminUsersService.suspend', () => {
  it('refuse l’auto-suspension sans rien écrire', async () => {
    const { service, setSuspension } = setup({});
    await expect(
      service.suspend('user-1', 'user-1', 'motif'),
    ).rejects.toMatchObject({ response: { code: 'cannot_suspend_self' } });
    expect(setSuspension).not.toHaveBeenCalled();
  });

  it('protège le dernier super-administrateur actif', async () => {
    const { service, setSuspension, record } = setup({ lastSuperAdmin: true });
    await expect(
      service.suspend('admin-1', 'user-1', 'motif'),
    ).rejects.toMatchObject({ response: { code: 'last_super_admin' } });
    expect(setSuspension).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('refuse un compte déjà suspendu, sans fermer de session ni auditer', async () => {
    const { service, revokeAllSessions, record } = setup({ updated: false });
    await expect(
      service.suspend('admin-1', 'user-1', 'motif'),
    ).rejects.toMatchObject({ response: { code: 'user_already_suspended' } });
    expect(revokeAllSessions).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('suspend, ferme les sessions et audite avec le motif', async () => {
    const { service, revokeAllSessions, record } = setup({});
    await service.suspend('admin-1', 'user-1', 'Fraude');
    expect(revokeAllSessions).toHaveBeenCalledWith(
      'user-1',
      'account_suspended',
      {},
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'user.suspended',
        actorUserId: 'admin-1',
        reason: 'Fraude',
        after: { status: 'SUSPENDED', revoked_sessions: 2 },
      }),
      {},
    );
  });
});
