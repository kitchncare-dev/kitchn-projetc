import type { PrismaService } from '../../core/database/prisma.service.js';
import type { PermissionsService } from '../permissions/permissions.service.js';
import {
  OrganizationAccessService,
  type OrganizationAccess,
} from './organization-access.service.js';

const organization = {
  id: 'org-1',
  type: 'CUSTOMER',
  status: 'ACTIVE',
  archivedAt: null,
};

function serviceWith(
  membership: unknown,
  permissions: string[],
  link: unknown = null,
) {
  const prisma = {
    client: {
      organizationMembership: {
        findUnique: vi.fn().mockResolvedValue(membership),
      },
      establishmentMembership: { findUnique: vi.fn().mockResolvedValue(link) },
    },
  } as unknown as PrismaService;
  const permissionsService = {
    getRolePermissionCodes: vi.fn().mockResolvedValue(permissions),
  } as unknown as PermissionsService;
  return new OrganizationAccessService(prisma, permissionsService);
}

const activeMembership = (
  org: object = organization,
  delegated: string[] = [],
) => ({
  roleId: 'role-1',
  revokedAt: null,
  organization: org,
  role: { code: 'CUSTOMER_MANAGER' },
  delegatedPermissions: delegated.map((code) => ({ permission: { code } })),
});

describe('OrganizationAccessService.require', () => {
  it('renvoie 404 (hors périmètre) à un non-membre ou à un membre retiré', async () => {
    await expect(
      serviceWith(null, []).require('u', 'org-1', 'organization.read'),
    ).rejects.toMatchObject({
      status: 404,
      response: { code: 'organization_not_found' },
    });
    const revoked = { ...activeMembership(), revokedAt: new Date() };
    await expect(
      serviceWith(revoked, ['organization.read']).require(
        'u',
        'org-1',
        'organization.read',
      ),
    ).rejects.toMatchObject({
      status: 404,
    });
  });

  it('renvoie « établissement introuvable » pour une route d’établissement', async () => {
    await expect(
      serviceWith(null, []).require(
        'u',
        'org-1',
        'establishment.read',
        'establishment',
      ),
    ).rejects.toMatchObject({
      response: { code: 'establishment_not_found' },
    });
  });

  it('renvoie 403 à un membre sans la permission', async () => {
    await expect(
      serviceWith(activeMembership(), ['organization.read']).require(
        'u',
        'org-1',
        'organization.update',
      ),
    ).rejects.toMatchObject({ status: 403, response: { code: 'forbidden' } });
  });

  it('accorde l’accès avec la permission', async () => {
    const access = await serviceWith(activeMembership(), [
      'organization.read',
    ]).require('u', 'org-1', 'organization.read');
    expect(access.roleCode).toBe('CUSTOMER_MANAGER');
  });

  it('dans une organisation suspendue : lecture permise, écriture refusée', async () => {
    const service = serviceWith(
      activeMembership({ ...organization, status: 'SUSPENDED' }),
      ['organization.read', 'organization.update'],
    );
    await expect(
      service.require('u', 'org-1', 'organization.read'),
    ).resolves.toBeDefined();
    await expect(
      service.require('u', 'org-1', 'organization.update'),
    ).rejects.toMatchObject({
      status: 403,
      response: { code: 'organization_suspended' },
    });
  });

  it('traite une organisation archivée comme hors périmètre', async () => {
    const archived = activeMembership({
      ...organization,
      archivedAt: new Date(),
    });
    await expect(
      serviceWith(archived, ['organization.read']).require(
        'u',
        'org-1',
        'organization.read',
      ),
    ).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('OrganizationAccessService.canAccessEstablishment', () => {
  const access = (permissions: string[]): OrganizationAccess =>
    ({ permissions: new Set(permissions) }) as unknown as OrganizationAccess;

  it('donne accès à tous les établissements avec establishment.access_all', async () => {
    expect(
      await serviceWith(null, []).canAccessEstablishment(
        access(['establishment.access_all']),
        'u',
        'e',
      ),
    ).toBe(true);
  });

  it('sinon, seulement aux établissements attribués et non retirés', async () => {
    expect(
      await serviceWith(null, [], { revokedAt: null }).canAccessEstablishment(
        access([]),
        'u',
        'e',
      ),
    ).toBe(true);
    expect(
      await serviceWith(null, [], {
        revokedAt: new Date(),
      }).canAccessEstablishment(access([]), 'u', 'e'),
    ).toBe(false);
    expect(
      await serviceWith(null, [], null).canAccessEstablishment(
        access([]),
        'u',
        'e',
      ),
    ).toBe(false);
  });
});

describe('OrganizationAccessService : permissions déléguées', () => {
  it('ajoute les permissions déléguées à celles du rôle, sans les compter comme permissions du rôle', async () => {
    const service = serviceWith(
      activeMembership(organization, ['equipment.manage']),
      ['equipment.read'],
    );
    const access = await service.require('u', 'org-1', 'equipment.manage');
    expect([...access.permissions].sort()).toEqual([
      'equipment.manage',
      'equipment.read',
    ]);
    expect([...access.rolePermissions]).toEqual(['equipment.read']);
  });

  it('refuse une permission ni donnée par le rôle ni déléguée', async () => {
    await expect(
      serviceWith(activeMembership(), ['equipment.read']).require(
        'u',
        'org-1',
        'equipment.manage',
      ),
    ).rejects.toMatchObject({ status: 403 });
  });
});
