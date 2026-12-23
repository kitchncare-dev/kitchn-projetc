import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { OrganizationAccessService } from '../organizations/organization-access.service.js';

/**
 * Organisation d'une proposition, pour les routes /v1/offers/{id} : celle du technicien. Lecture sous RLS : seule
 * l'organisation du technicien voit la proposition (404 sinon).
 */
@Injectable()
export class OfferScopeResolver implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: OrganizationAccessService,
  ) {}

  onModuleInit(): void {
    this.access.registerScopeResolver('technician_offer', async (id) => {
      const offer = await this.prisma.client.technicianOffer.findUnique({
        where: { id },
        select: {
          technicianOrganizationId: true,
          technicianProfile: { select: { userId: true } },
        },
      });
      return offer
        ? {
            organizationId: offer.technicianOrganizationId,
            establishmentId: null,
            technicianUserId: offer.technicianProfile.userId,
          }
        : null;
    });
  }
}
