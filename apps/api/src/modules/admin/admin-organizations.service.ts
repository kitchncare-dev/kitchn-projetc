import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import type { Organization } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { EstablishmentDto } from '../organizations/dto/establishment.dto.js';
import { EstablishmentsService } from '../organizations/establishments.service.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import {
  AdminOrganizationDto,
  type AdminOrganizationDetailDto,
} from './dto/admin-organization.dto.js';

/** Nombre de membres et d'établissements montrés dans le détail. */
const DETAIL_PAGE = { take: 100, skip: 0 };

/** Back-office des organisations (F06, lot 2) : orchestre organizations et audit, sans table propre. */
@Injectable()
export class AdminOrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly organizations: OrganizationsService,
    private readonly establishments: EstablishmentsService,
    private readonly audit: AuditService,
  ) {}

  search(
    filters: Parameters<OrganizationsService['search']>[0],
    page: Page,
  ): Promise<Paginated<Organization>> {
    return this.organizations.search(filters, page);
  }

  async detail(id: string): Promise<AdminOrganizationDetailDto> {
    const organization = await this.organizations.getById(id);
    const [members, establishments] = await Promise.all([
      this.organizations.listMembers(id, DETAIL_PAGE),
      this.establishments.listForOrganization(id, DETAIL_PAGE),
    ]);
    return Object.assign(
      {},
      AdminOrganizationDto.fromOrganization(organization),
      {
        members: members.items,
        members_total: members.total,
        establishments: establishments.items.map((establishment) =>
          EstablishmentDto.from(establishment),
        ),
        establishments_total: establishments.total,
      },
    );
  }

  /** Suspend une organisation : ses membres la lisent encore, mais n'y écrivent plus. Sessions conservées. */
  async suspend(
    actorId: string,
    id: string,
    reason: string,
  ): Promise<AdminOrganizationDetailDto> {
    await this.prisma.client.$transaction(async (tx) => {
      await this.organizations.getById(id, tx);
      if (!(await this.organizations.setSuspension(id, { reason }, tx))) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'Cette organisation est déjà suspendue',
          'organization_already_suspended',
        );
      }
      await this.audit.record(
        {
          action: AuditAction.OrganizationSuspended,
          resourceType: AuditResource.Organization,
          resourceId: id,
          actorUserId: actorId,
          organizationId: id,
          before: { status: 'ACTIVE' },
          after: { status: 'SUSPENDED' },
          reason,
        },
        tx,
      );
    });
    return this.detail(id);
  }

  async reactivate(
    actorId: string,
    id: string,
    reason: string,
  ): Promise<AdminOrganizationDetailDto> {
    await this.prisma.client.$transaction(async (tx) => {
      await this.organizations.getById(id, tx);
      if (!(await this.organizations.setSuspension(id, null, tx))) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'Cette organisation n’est pas suspendue',
          'organization_not_suspended',
        );
      }
      await this.audit.record(
        {
          action: AuditAction.OrganizationReactivated,
          resourceType: AuditResource.Organization,
          resourceId: id,
          actorUserId: actorId,
          organizationId: id,
          before: { status: 'SUSPENDED' },
          after: { status: 'ACTIVE' },
          reason,
        },
        tx,
      );
    });
    return this.detail(id);
  }
}
