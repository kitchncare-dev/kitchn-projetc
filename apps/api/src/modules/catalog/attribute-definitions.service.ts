import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { UNIQUE_VIOLATION } from '../../core/errors/api-exceptions.js';
import {
  Prisma,
  type EquipmentAttributeDefinition,
} from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { CatalogErrors } from './catalog-errors.js';
import type {
  AttributeDefinitionDto,
  CreateAttributeDefinitionDto,
  UpdateAttributeDefinitionDto,
} from './dto/catalog.dto.js';

export function toAttributeDefinitionDto(
  definition: EquipmentAttributeDefinition,
): AttributeDefinitionDto {
  return {
    id: definition.id,
    code: definition.code,
    label: definition.label,
    value_type: definition.valueType,
    unit: definition.unit,
    allowed_values: (definition.allowedValues as string[] | null) ?? null,
  };
}

/** Valeurs permises et unité cohérentes avec le type de valeur (contrôlé aussi en base). */
function checkShape(
  valueType: EquipmentAttributeDefinition['valueType'],
  unit: string | null,
  allowedValues: string[] | null,
): void {
  if (valueType === 'ENUM' && !allowedValues?.length)
    throw CatalogErrors.invalidAttributeDefinition(
      'Une liste de valeurs permises est obligatoire pour ENUM',
    );
  if (valueType !== 'ENUM' && allowedValues)
    throw CatalogErrors.invalidAttributeDefinition(
      'Les valeurs permises sont réservées au type ENUM',
    );
  if (valueType !== 'NUMBER' && unit)
    throw CatalogErrors.invalidAttributeDefinition(
      'L’unité est réservée au type NUMBER',
    );
}

/** Caractéristiques dynamiques du catalogue (F07). Le code et le type de valeur ne changent jamais. */
@Injectable()
export class AttributeDefinitionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(): Promise<EquipmentAttributeDefinition[]> {
    return this.prisma.client.equipmentAttributeDefinition.findMany({
      orderBy: { label: 'asc' },
    });
  }

  async create(
    input: CreateAttributeDefinitionDto,
  ): Promise<EquipmentAttributeDefinition> {
    const unit = input.unit ?? null;
    const allowedValues = input.allowed_values ?? null;
    checkShape(input.value_type, unit, allowedValues);
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const created = await tx.equipmentAttributeDefinition.create({
          data: {
            code: input.code,
            label: input.label,
            valueType: input.value_type,
            unit,
            allowedValues: allowedValues ?? Prisma.DbNull,
          },
        });
        await this.audit.record(
          {
            action: AuditAction.AttributeDefinitionCreated,
            resourceType: AuditResource.AttributeDefinition,
            resourceId: created.id,
            after: toAttributeDefinitionDto(created),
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
        throw CatalogErrors.attributeCodeTaken();
      throw error;
    }
  }

  /**
   * Modifie le libellé, l'unité ou les valeurs permises. Retirer une valeur permise ne modifie pas
   * les équipements qui l'utilisent déjà (F08) : elle ne sera simplement plus proposée.
   */
  async update(
    id: string,
    input: UpdateAttributeDefinitionDto,
  ): Promise<EquipmentAttributeDefinition> {
    return this.prisma.client.$transaction(async (tx) => {
      const current = await tx.equipmentAttributeDefinition.findUnique({
        where: { id },
      });
      if (!current) throw CatalogErrors.attributeNotFound();
      const unit = input.unit === undefined ? current.unit : input.unit;
      const allowedValues =
        input.allowed_values === undefined
          ? (current.allowedValues as string[] | null)
          : input.allowed_values;
      checkShape(current.valueType, unit, allowedValues);
      const updated = await tx.equipmentAttributeDefinition.update({
        where: { id },
        data: {
          label: input.label,
          unit,
          allowedValues: allowedValues ?? Prisma.DbNull,
        },
      });
      await this.audit.record(
        {
          action: AuditAction.AttributeDefinitionUpdated,
          resourceType: AuditResource.AttributeDefinition,
          resourceId: id,
          before: toAttributeDefinitionDto(current),
          after: toAttributeDefinitionDto(updated),
        },
        tx,
      );
      return updated;
    });
  }
}
