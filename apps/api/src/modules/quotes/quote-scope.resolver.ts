import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { OrganizationAccessService } from '../organizations/organization-access.service.js';

/**
 * Organisation et établissement d'un devis, pour les routes du restaurateur /v1/quotes/{id} : ceux de la demande
 * (organisation cliente). Lecture sous RLS ; le technicien n'est pas membre de l'organisation cliente (404).
 */
@Injectable()
export class QuoteScopeResolver implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: OrganizationAccessService,
  ) {}

  onModuleInit(): void {
    this.access.registerScopeResolver('quote', async (id) => {
      const quote = await this.prisma.client.quote.findUnique({
        where: { id },
        select: {
          organizationId: true,
          serviceRequest: { select: { establishmentId: true } },
        },
      });
      return quote
        ? {
            organizationId: quote.organizationId,
            establishmentId: quote.serviceRequest.establishmentId,
          }
        : null;
    });
  }
}
