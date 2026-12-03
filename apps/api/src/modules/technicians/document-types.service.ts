import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import {
  ApiException,
  UNIQUE_VIOLATION,
} from '../../core/errors/api-exceptions.js';
import {
  Prisma,
  type TechnicianDocumentType,
} from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import type {
  CreateDocumentTypeDto,
  UpdateDocumentTypeDto,
} from './dto/technician.dto.js';
import { toDocumentTypeDto } from './technician.mapper.js';

/**
 * Types de justificatifs des techniciens (F10) : référence configurable par l'administration (exigé ou non,
 * date d'expiration ou non). On désactive, on ne supprime pas. Audité.
 */
@Injectable()
export class DocumentTypesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(includeInactive = false): Promise<TechnicianDocumentType[]> {
    return this.prisma.client.technicianDocumentType.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: [{ position: 'asc' }, { label: 'asc' }],
    });
  }

  /** Type actif par code ; 422 sinon. */
  async getActiveByCode(code: string): Promise<TechnicianDocumentType> {
    const type = await this.prisma.client.technicianDocumentType.findUnique({
      where: { code },
    });
    if (!type || !type.isActive) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Type de justificatif inconnu',
        'unknown_document_type',
      );
    }
    return type;
  }

  async create(input: CreateDocumentTypeDto): Promise<TechnicianDocumentType> {
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const created = await tx.technicianDocumentType.create({
          data: {
            code: input.code,
            label: input.label,
            description: input.description ?? null,
            isRequired: input.is_required ?? false,
            requiresExpiry: input.requires_expiry ?? false,
            position: input.position ?? 0,
          },
        });
        await this.audit.record(
          {
            action: AuditAction.TechnicianDocumentTypeCreated,
            resourceType: AuditResource.TechnicianDocumentType,
            resourceId: created.id,
            after: toDocumentTypeDto(created),
          },
          tx,
        );
        return created;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === UNIQUE_VIOLATION
      )
        throw new ApiException(
          HttpStatus.CONFLICT,
          'Ce code de justificatif existe déjà',
          'document_type_code_taken',
        );
      throw error;
    }
  }

  async update(
    id: string,
    input: UpdateDocumentTypeDto,
  ): Promise<TechnicianDocumentType> {
    return this.prisma.client.$transaction(async (tx) => {
      const current = await tx.technicianDocumentType.findUnique({
        where: { id },
      });
      if (!current) {
        throw new ApiException(
          HttpStatus.NOT_FOUND,
          'Type de justificatif introuvable',
          'document_type_not_found',
        );
      }
      const updated = await tx.technicianDocumentType.update({
        where: { id },
        data: {
          label: input.label,
          description: input.description,
          isRequired: input.is_required,
          requiresExpiry: input.requires_expiry,
          isActive: input.is_active,
          position: input.position,
        },
      });
      await this.audit.record(
        {
          action: AuditAction.TechnicianDocumentTypeUpdated,
          resourceType: AuditResource.TechnicianDocumentType,
          resourceId: id,
          before: toDocumentTypeDto(current),
          after: toDocumentTypeDto(updated),
        },
        tx,
      );
      return updated;
    });
  }
}
