import type { Prisma } from '../../generated/prisma/client.js';
import type { EquipmentDto, PlateDetailDto } from './dto/equipment.dto.js';
import { formatDate, type EquipmentState } from './equipment-fields.js';

/** Relations chargées avec un équipement pour produire sa fiche. */
export const EQUIPMENT_INCLUDE = {
  library: {
    select: {
      id: true,
      name: true,
      establishment: { select: { id: true, name: true } },
    },
  },
  equipmentType: {
    select: {
      id: true,
      name: true,
      category: { select: { id: true, name: true } },
    },
  },
  brand: { select: { id: true, name: true } },
  documents: {
    where: { archivedAt: null, kind: 'WARRANTY' },
    select: { id: true },
  },
} satisfies Prisma.EquipmentInclude;

export type EquipmentRow = Prisma.EquipmentGetPayload<{
  include: typeof EQUIPMENT_INCLUDE;
}>;

/** Toujours libellé puis valeur : en base, l'ordre des clés d'un objet JSON n'est pas gardé. */
function plateDetailsOf(value: Prisma.JsonValue): PlateDetailDto[] {
  return (value as unknown as PlateDetailDto[]).map((detail) => ({
    label: detail.label,
    value: detail.value,
  }));
}

/** État normalisé d'un équipement lu en base (point de départ d'une modification). */
export function stateOf(equipment: EquipmentRow): EquipmentState {
  return {
    equipmentTypeId: equipment.equipmentTypeId,
    customTypeName: equipment.customTypeName,
    thermalClass: equipment.thermalClass,
    name: equipment.name,
    brandId: equipment.brandId,
    customBrandName: equipment.customBrandName,
    model: equipment.model,
    serialNumber: equipment.serialNumber,
    purchaseDate: equipment.purchaseDate,
    purchaseDatePrecision: equipment.purchaseDatePrecision,
    purchaseCondition: equipment.purchaseCondition,
    warrantyStatus: equipment.warrantyStatus,
    warrantyEndDate: equipment.warrantyEndDate,
    powerKw: equipment.powerKw === null ? null : equipment.powerKw.toNumber(),
    knownIssues: equipment.knownIssues,
    issueFrequency: equipment.issueFrequency,
    replacedParts: equipment.replacedParts,
    description: equipment.description,
    locationInEstablishment: equipment.locationInEstablishment,
    attributes: (equipment.attributes ?? {}) as Record<string, unknown>,
    plateDetails: plateDetailsOf(equipment.plateDetails),
  };
}

/** Colonnes Prisma d'un état validé (la classe thermique est alors toujours connue). */
export function dataOf(
  state: EquipmentState,
): Omit<
  Prisma.EquipmentUncheckedCreateInput,
  'organizationId' | 'libraryId' | 'createdById'
> {
  if (!state.thermalClass) throw new Error('Classe thermique non résolue');
  return {
    equipmentTypeId: state.equipmentTypeId,
    customTypeName: state.customTypeName,
    thermalClass: state.thermalClass,
    name: state.name,
    brandId: state.brandId,
    customBrandName: state.customBrandName,
    model: state.model,
    serialNumber: state.serialNumber,
    purchaseDate: state.purchaseDate,
    purchaseDatePrecision: state.purchaseDatePrecision,
    purchaseCondition: state.purchaseCondition,
    warrantyStatus: state.warrantyStatus,
    warrantyEndDate: state.warrantyEndDate,
    powerKw: state.powerKw,
    knownIssues: state.knownIssues,
    issueFrequency: state.issueFrequency,
    replacedParts: state.replacedParts,
    description: state.description,
    locationInEstablishment: state.locationInEstablishment,
    attributes: state.attributes as Prisma.InputJsonValue,
    plateDetails: state.plateDetails.map(({ label, value }) => ({
      label,
      value,
    })),
  };
}

/** Actions possibles : seulement pour qui a equipment.manage ; un équipement archivé ne peut qu'être restauré. */
export function allowedActions(
  equipment: { archivedAt: Date | null },
  canManage: boolean,
): string[] {
  if (!canManage) return [];
  return equipment.archivedAt
    ? ['restore']
    : ['update', 'move', 'archive', 'add_document'];
}

export function toEquipmentDto(
  equipment: EquipmentRow,
  canManage: boolean,
): EquipmentDto {
  const typeName =
    equipment.equipmentType?.name ?? equipment.customTypeName ?? '';
  return {
    id: equipment.id,
    organization_id: equipment.organizationId,
    establishment: {
      id: equipment.library.establishment.id,
      name: equipment.library.establishment.name,
    },
    library: { id: equipment.library.id, name: equipment.library.name },
    display_name: equipment.name ?? typeName,
    name: equipment.name,
    thermal_class: equipment.thermalClass,
    equipment_type: equipment.equipmentType
      ? {
          id: equipment.equipmentType.id,
          name: equipment.equipmentType.name,
          category_id: equipment.equipmentType.category.id,
          category_name: equipment.equipmentType.category.name,
        }
      : null,
    custom_type_name: equipment.customTypeName,
    brand: equipment.brand
      ? { id: equipment.brand.id, name: equipment.brand.name }
      : null,
    custom_brand_name: equipment.customBrandName,
    model: equipment.model,
    serial_number: equipment.serialNumber,
    purchase_date: formatDate(equipment.purchaseDate),
    purchase_date_precision: equipment.purchaseDatePrecision,
    purchase_condition: equipment.purchaseCondition,
    warranty_status: equipment.warrantyStatus,
    warranty_end_date: formatDate(equipment.warrantyEndDate),
    warranty_document_missing:
      equipment.warrantyStatus === 'YES' && equipment.documents.length === 0,
    power_kw: equipment.powerKw === null ? null : equipment.powerKw.toNumber(),
    known_issues: equipment.knownIssues,
    issue_frequency: equipment.issueFrequency,
    replaced_parts: equipment.replacedParts,
    description: equipment.description,
    location_in_establishment: equipment.locationInEstablishment,
    attributes: (equipment.attributes ?? {}) as Record<string, unknown>,
    plate_details: plateDetailsOf(equipment.plateDetails),
    archived_at: equipment.archivedAt?.toISOString() ?? null,
    version: equipment.version,
    allowed_actions: allowedActions(equipment, canManage),
    created_at: equipment.createdAt.toISOString(),
    updated_at: equipment.updatedAt.toISOString(),
  };
}
