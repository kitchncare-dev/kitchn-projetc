import type { PrismaService } from '../../core/database/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { PermissionsService } from './permissions.service.js';

const record = vi.fn();
const audit = { record } as unknown as AuditService;

function serviceWith(rows: unknown[]): PermissionsService {
  const prisma = {
    client: { userRole: { findMany: vi.fn().mockResolvedValue(rows) } },
  } as unknown as PrismaService;
  return new PermissionsService(prisma, audit);
}

describe('PermissionsService', () => {
  it('renvoie des listes vides sans rôle', async () => {
    const result = await serviceWith([]).getEffectiveForUser('user-1');
    expect(result).toEqual({ roles: [], permissions: [] });
  });

  it('déduplique et trie rôles et permissions', async () => {
    const rows = [
      {
        role: {
          code: 'B_ROLE',
          permissions: [
            { permission: { code: 'z:read' } },
            { permission: { code: 'a:read' } },
          ],
        },
      },
      {
        role: {
          code: 'A_ROLE',
          permissions: [{ permission: { code: 'a:read' } }],
        },
      },
    ];
    const result = await serviceWith(rows).getEffectiveForUser('user-1');
    expect(result).toEqual({
      roles: ['A_ROLE', 'B_ROLE'],
      permissions: ['a:read', 'z:read'],
    });
  });
});

describe('PermissionsService.hasPlatformPermission', () => {
  it('accorde la permission quand un rôle actif la contient', async () => {
    const service = serviceWith([
      {
        role: {
          code: 'SUPPORT',
          permissions: [{ permission: { code: 'admin:user.read' } }],
        },
      },
    ]);
    expect(
      await service.hasPlatformPermission('user-1', 'admin:user.read'),
    ).toBe(true);
    expect(
      await service.hasPlatformPermission('user-1', 'admin:role.assign'),
    ).toBe(false);
  });

  it('accorde toutes les permissions à SUPER_ADMIN', async () => {
    const service = serviceWith([
      { role: { code: 'SUPER_ADMIN', permissions: [] } },
    ]);
    expect(await service.hasPlatformPermission('user-1', 'nimporte:quoi')).toBe(
      true,
    );
  });

  it('refuse sans rôle', async () => {
    expect(
      await serviceWith([]).hasPlatformPermission('user-1', 'admin:role.read'),
    ).toBe(false);
  });
});

describe('PermissionsService.revokePlatformRole', () => {
  it('refuse de retirer le dernier super-administrateur actif', async () => {
    const tx = {
      userRole: { count: vi.fn().mockResolvedValue(0), updateMany: vi.fn() },
    };
    const prisma = {
      client: {
        role: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'role-sa',
            code: 'SUPER_ADMIN',
            scope: 'PLATFORM',
          }),
        },
        $transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
      },
    } as unknown as PrismaService;
    await expect(
      new PermissionsService(prisma, audit).revokePlatformRole(
        'user-1',
        'role-sa',
        'admin-1',
      ),
    ).rejects.toMatchObject({
      response: { code: 'last_super_admin' },
    });
    expect(tx.userRole.updateMany).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
});
