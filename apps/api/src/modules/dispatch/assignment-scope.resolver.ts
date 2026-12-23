import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { OrganizationAccessService } from '../organizations/organization-access.service.js';

/**
 * Organisation d'une affectation, pour les routes /v1/assignments/{id} (et les routes du technicien du devis,
 * F15) : celle du technicien. Lecture sous RLS (organisation cliente ou du technicien) ; l'organisation cliente
 * n'en est pas membre et reçoit donc 404.
 */
@Injectable()
export class AssignmentScopeResolver implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: OrganizationAccessService,
  ) {}

  onModuleInit(): void {
    this.access.registerScopeResolver('assignment', async (id) => {
      const assignment = await this.prisma.client.assignment.findUnique({
        where: { id },
        select: { technicianOrganizationId: true, technicianUserId: true },
      });
      return assignment
        ? {
            organizationId: assignment.technicianOrganizationId,
            establishmentId: null,
            technicianUserId: assignment.technicianUserId,
          }
        : null;
    });
  }
}
