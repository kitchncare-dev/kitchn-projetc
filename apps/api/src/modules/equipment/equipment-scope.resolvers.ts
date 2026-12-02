import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { OrganizationAccessService } from '../organizations/organization-access.service.js';

/**
 * Apprend au contrôle d'accès des organisations à retrouver l'organisation et l'établissement d'une bibliothèque,
 * d'un équipement ou d'un document d'équipement (routes /v1/libraries/{id}, /v1/equipment/{id}…).
 * Lecture sous RLS : une ressource d'une autre organisation est introuvable (404).
 */
@Injectable()
export class EquipmentScopeResolvers implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: OrganizationAccessService,
  ) {}

  onModuleInit(): void {
    this.access.registerScopeResolver('library', async (id) => {
      const library = await this.prisma.client.library.findUnique({
        where: { id },
        select: { organizationId: true, establishmentId: true },
      });
      return library;
    });
    this.access.registerScopeResolver('equipment', async (id) => {
      const equipment = await this.prisma.client.equipment.findUnique({
        where: { id },
        select: {
          organizationId: true,
          library: { select: { establishmentId: true } },
        },
      });
      return equipment
        ? {
            organizationId: equipment.organizationId,
            establishmentId: equipment.library.establishmentId,
          }
        : null;
    });
    this.access.registerScopeResolver('equipment_document', async (id) => {
      const document = await this.prisma.client.equipmentDocument.findUnique({
        where: { id },
        select: {
          organizationId: true,
          equipment: {
            select: { library: { select: { establishmentId: true } } },
          },
        },
      });
      return document
        ? {
            organizationId: document.organizationId,
            establishmentId: document.equipment.library.establishmentId,
          }
        : null;
    });
  }
}
