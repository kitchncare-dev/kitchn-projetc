import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { OrganizationAccessService } from '../organizations/organization-access.service.js';

/**
 * Apprend au contrôle d'accès des organisations à retrouver l'organisation et l'établissement d'une demande
 * (routes /v1/service-requests/{id}). Lecture sous RLS : une demande d'une autre organisation est introuvable (404).
 */
@Injectable()
export class ServiceRequestScopeResolver implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: OrganizationAccessService,
  ) {}

  onModuleInit(): void {
    this.access.registerScopeResolver('service_request', async (id) =>
      this.prisma.client.serviceRequest.findUnique({
        where: { id },
        select: { organizationId: true, establishmentId: true },
      }),
    );
  }
}
