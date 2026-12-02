import type { PrismaService } from '../../core/database/prisma.service.js';
import { PermissionsService } from './permissions.service.js';

function serviceWith(rows: unknown[]): PermissionsService {
  const prisma = {
    client: { userRole: { findMany: vi.fn().mockResolvedValue(rows) } },
  } as unknown as PrismaService;
  return new PermissionsService(prisma);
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
