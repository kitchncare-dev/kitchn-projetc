import {
  HttpStatus,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import type {
  EquipmentEventType,
  Prisma,
} from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import {
  type AttributeSpec,
  validateAttributeValues,
} from '../catalog/attribute-values.js';
import { BrandsService } from '../catalog/brands.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import type { EquipmentTypeDetailDto } from '../catalog/dto/catalog.dto.js';
import {
  OrganizationAccessService,
  OUT_OF_SCOPE,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import type {
  CreateEquipmentBatchDto,
  CreateEquipmentDto,
  EquipmentDto,
  EquipmentEventDto,
  EquipmentFieldsDto,
  EquipmentQueryDto,
  UpdateEquipmentDto,
} from './dto/equipment.dto.js';
import {
  changedFields,
  EMPTY_STATE,
  mergeEquipmentFields,
  type EquipmentState,
} from './equipment-fields.js';
import {
  dataOf,
  EQUIPMENT_INCLUDE,
  stateOf,
  toEquipmentDto,
  type EquipmentRow,
} from './equipment.mapper.js';

/** Permission de gestion des équipements (rôle propriétaire, ou déléguée par un propriétaire). */
export const EQUIPMENT_MANAGE = 'equipment.manage';

const conflict = (detail: string, code: string) =>
  new ApiException(HttpStatus.CONFLICT, detail, code);
const invalid = (detail: string, code: string) =>
  new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, detail, code);

const VERSION_CONFLICT = () =>
  conflict(
    'La fiche a été modifiée entre-temps : recharger avant de modifier',
    'version_conflict',
  );
const ARCHIVED = () =>
  conflict(
    'Cet équipement est archivé : le restaurer avant de le modifier',
    'equipment_archived',
  );

type LibraryWithEstablishment = {
  id: string;
  name: string;
  organizationId: string;
  establishmentId: string;
  establishment: { id: string; name: string };
};

const LIBRARY_SELECT = {
  id: true,
  name: true,
  organizationId: true,
  establishmentId: true,
  establishment: { select: { id: true, name: true } },
} as const;

/** Emplacement d'un équipement, tel qu'il est noté dans l'historique (création, déplacement). */
function placeOf(library: LibraryWithEstablishment) {
  return {
    library_id: library.id,
    library_name: library.name,
    establishment_id: library.establishment.id,
    establishment_name: library.establishment.name,
  };
}

function specsOf(type: EquipmentTypeDetailDto): AttributeSpec[] {
  return type.attributes.map((attribute) => ({
    code: attribute.code,
    label: attribute.label,
    valueType: attribute.value_type as AttributeSpec['valueType'],
    allowedValues: attribute.allowed_values,
    isRequired: attribute.is_required,
  }));
}

/**
 * Équipements (F08) : une fiche = une machine physique (R12), rangée dans une bibliothèque d'un établissement.
 * Seul module qui écrit dans equipment et equipment_events. L'accès (organisation, établissement, permission)
 * est vérifié avant par OrganizationAccessGuard ; ce service applique les règles de la fiche.
 */
@Injectable()
export class EquipmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly brands: BrandsService,
    private readonly access: OrganizationAccessService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ lecture

  async list(
    access: OrganizationAccess,
    userId: string,
    query: EquipmentQueryDto,
    page: Page,
  ): Promise<Paginated<EquipmentDto>> {
    const establishments = await this.access.accessibleEstablishmentIds(
      access,
      userId,
    );
    const categories = query.category_id
      ? await this.catalog.categoryWithDescendants(query.category_id)
      : undefined;
    const q = query.q;
    const contains = q
      ? { contains: q, mode: 'insensitive' as const }
      : undefined;
    const where: Prisma.EquipmentWhereInput = {
      organizationId: access.organization.id,
      archivedAt: query.include_archived ? undefined : null,
      libraryId: query.library_id,
      thermalClass: query.thermal_class,
      equipmentTypeId: query.equipment_type_id,
      brandId: query.brand_id,
      warrantyStatus: query.warranty_status,
      AND: [
        establishments
          ? { library: { establishmentId: { in: establishments } } }
          : {},
        query.establishment_id
          ? { library: { establishmentId: query.establishment_id } }
          : {},
        categories ? { equipmentType: { categoryId: { in: categories } } } : {},
        q
          ? {
              OR: [
                { name: contains },
                { customTypeName: contains },
                { customBrandName: contains },
                { model: contains },
                { serialNumber: contains },
                { equipmentType: { name: contains } },
                { brand: { name: contains } },
              ],
            }
          : {},
      ],
    };
    const [items, total] = await Promise.all([
      this.prisma.client.equipment.findMany({
        where,
        include: EQUIPMENT_INCLUDE,
        orderBy: [
          ...(query.sort === 'MOST_REQUESTED'
            ? [{ serviceRequests: { _count: 'desc' as const } }]
            : []),
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        ...page,
      }),
      this.prisma.client.equipment.count({ where }),
    ]);
    const canManage = access.permissions.has(EQUIPMENT_MANAGE);
    return {
      items: items.map((item) => toEquipmentDto(item, canManage)),
      total,
    };
  }

  async get(access: OrganizationAccess, id: string): Promise<EquipmentDto> {
    return toEquipmentDto(
      await this.find(id),
      access.permissions.has(EQUIPMENT_MANAGE),
    );
  }

  async events(id: string, page: Page): Promise<Paginated<EquipmentEventDto>> {
    const where = { equipmentId: id };
    const [items, total] = await Promise.all([
      this.prisma.client.equipmentEvent.findMany({
        where,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        ...page,
      }),
      this.prisma.client.equipmentEvent.count({ where }),
    ]);
    return {
      items: items.map((event) => ({
        id: event.id,
        event_type: event.eventType,
        actor_user_id: event.actorUserId,
        details: event.details ?? null,
        occurred_at: event.occurredAt.toISOString(),
      })),
      total,
    };
  }

  // ------------------------------------------------------------------ écriture

  async create(
    access: OrganizationAccess,
    libraryId: string,
    input: CreateEquipmentDto,
    userId: string,
  ): Promise<EquipmentDto> {
    const [created] = await this.createMany(access, libraryId, [input], userId);
    return created;
  }

  /**
   * Plusieurs appareils identiques en une fois (quantité) : champs communs + ce qui diffère pour chacun
   * (n° de série, date d'achat, garantie…). Une fiche par machine (R12), tout ou rien.
   */
  async createBatch(
    access: OrganizationAccess,
    libraryId: string,
    input: CreateEquipmentBatchDto,
    userId: string,
  ): Promise<EquipmentDto[]> {
    const inputs = input.items.map((item) => {
      const merged: EquipmentFieldsDto = Object.assign({}, input.common);
      for (const [key, value] of Object.entries(item)) {
        if (value !== undefined)
          (merged as Record<string, unknown>)[key] = value;
      }
      return merged;
    });
    return this.createMany(access, libraryId, inputs, userId);
  }

  async update(
    access: OrganizationAccess,
    id: string,
    input: UpdateEquipmentDto,
    userId: string,
  ): Promise<EquipmentDto> {
    const current = await this.find(id);
    if (current.archivedAt) throw ARCHIVED();
    if (input.version !== current.version) throw VERSION_CONFLICT();
    const before = stateOf(current);
    const { version: _version, ...fields } = input;
    const after = await this.resolveState(before, fields);
    const changes = changedFields(before, after);
    if (changes.length > 0) {
      await this.prisma.client.$transaction(async (tx) => {
        const { count } = await tx.equipment.updateMany({
          where: { id, version: input.version },
          data: { ...dataOf(after), version: { increment: 1 } },
        });
        if (count !== 1) throw VERSION_CONFLICT();
        await this.addEvent(tx, current, 'UPDATED', userId, {
          fields: changes,
        });
      });
    }
    return this.get(access, id);
  }

  /** Déplace vers une autre bibliothèque de la même organisation (erreur de saisie, déménagement). */
  async move(
    access: OrganizationAccess,
    id: string,
    targetLibraryId: string,
    version: number,
    userId: string,
  ): Promise<EquipmentDto> {
    const current = await this.find(id);
    if (current.archivedAt) throw ARCHIVED();
    const from = await this.library(current.libraryId);
    const to = await this.prisma.client.library.findUnique({
      where: { id: targetLibraryId },
      select: LIBRARY_SELECT,
    });
    // Autre organisation, ou établissement non accessible : la destination « n'existe pas » pour l'utilisateur
    if (
      !to ||
      to.organizationId !== current.organizationId ||
      !(await this.access.canAccessEstablishment(
        access,
        userId,
        to.establishmentId,
      ))
    )
      throw OUT_OF_SCOPE('library');
    if (to.id === current.libraryId)
      throw conflict(
        'L’équipement est déjà dans cette bibliothèque',
        'same_library',
      );
    if (version !== current.version) throw VERSION_CONFLICT();
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.equipment.updateMany({
        where: { id, version },
        data: { libraryId: to.id, version: { increment: 1 } },
      });
      if (count !== 1) throw VERSION_CONFLICT();
      const details = { from: placeOf(from), to: placeOf(to) };
      await this.addEvent(tx, current, 'MOVED', userId, details);
      await this.audit.record(
        {
          action: AuditAction.EquipmentMoved,
          resourceType: AuditResource.Equipment,
          resourceId: id,
          actorUserId: userId,
          organizationId: current.organizationId,
          before: details.from,
          after: details.to,
        },
        tx,
      );
    });
    return this.get(access, id);
  }

  /** Archive (suppression logique) : l'historique et les documents sont conservés. */
  archive(
    access: OrganizationAccess,
    id: string,
    userId: string,
  ): Promise<EquipmentDto> {
    return this.setArchived(access, id, userId, true);
  }

  restore(
    access: OrganizationAccess,
    id: string,
    userId: string,
  ): Promise<EquipmentDto> {
    return this.setArchived(access, id, userId, false);
  }

  /** Note un événement dans l'historique d'un équipement (aussi utilisé pour les documents). */
  addEvent(
    tx: Tx,
    equipment: { id: string; organizationId: string },
    eventType: EquipmentEventType,
    actorUserId: string | null,
    details?: Record<string, unknown>,
  ): Promise<unknown> {
    return tx.equipmentEvent.create({
      data: {
        organizationId: equipment.organizationId,
        equipmentId: equipment.id,
        eventType,
        actorUserId,
        details: (details ?? undefined) as Prisma.InputJsonValue | undefined,
      },
      select: { id: true },
    });
  }

  /** Équipement lu (la RLS et la garde ont déjà vérifié le périmètre) ; 404 sinon. */
  async find(id: string): Promise<EquipmentRow> {
    const equipment = await this.prisma.client.equipment.findUnique({
      where: { id },
      include: EQUIPMENT_INCLUDE,
    });
    if (!equipment) throw OUT_OF_SCOPE('equipment');
    return equipment;
  }

  // ------------------------------------------------------------------ interne

  private async createMany(
    access: OrganizationAccess,
    libraryId: string,
    inputs: EquipmentFieldsDto[],
    userId: string,
  ): Promise<EquipmentDto[]> {
    const library = await this.library(libraryId);
    const states: EquipmentState[] = [];
    for (const input of inputs)
      states.push(await this.resolveState(EMPTY_STATE, input));
    const ids = await this.prisma.client.$transaction(async (tx) => {
      const created: string[] = [];
      for (const state of states) {
        const equipment = await tx.equipment.create({
          data: {
            ...dataOf(state),
            organizationId: library.organizationId,
            libraryId: library.id,
            createdById: userId,
          },
          select: { id: true, organizationId: true },
        });
        await this.addEvent(tx, equipment, 'CREATED', userId, placeOf(library));
        created.push(equipment.id);
      }
      return created;
    });
    const canManage = access.permissions.has(EQUIPMENT_MANAGE);
    const rows = await this.prisma.client.equipment.findMany({
      where: { id: { in: ids } },
      include: EQUIPMENT_INCLUDE,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.map((id) => toEquipmentDto(byId.get(id)!, canManage));
  }

  /**
   * Applique une saisie à un état et la valide entièrement : cohérence des champs (equipment-fields), type
   * proposé par le catalogue (s'il change), classe thermique du type, marque proposée (si elle change) et
   * caractéristiques du type. Un équipement garde son type ou sa marque même s'ils ne sont plus proposés.
   */
  private async resolveState(
    current: EquipmentState,
    input: EquipmentFieldsDto,
  ): Promise<EquipmentState> {
    const state = mergeEquipmentFields(current, input);
    if (state.equipmentTypeId) {
      const typeChanged = state.equipmentTypeId !== current.equipmentTypeId;
      const type = typeChanged
        ? await this.catalog.getSelectableType(state.equipmentTypeId)
        : await this.catalog.typeDetail(state.equipmentTypeId);
      if (input.thermal_class && input.thermal_class !== type.thermal_class)
        throw invalid(
          'La classe thermique (Chaud / Froid) est celle du type choisi',
          'thermal_class_mismatch',
        );
      state.thermalClass = type.thermal_class as EquipmentState['thermalClass'];
      if (input.attributes !== undefined || typeChanged) {
        const { values, errors } = validateAttributeValues(
          specsOf(type),
          input.attributes ?? (typeChanged ? {} : state.attributes),
        );
        if (errors.length > 0) {
          throw new UnprocessableEntityException({
            detail: 'Caractéristiques invalides pour ce type',
            code: 'invalid_attributes',
            errors: errors.map((error) => ({
              field: `attributes.${error.code}`,
              messages: [error.message],
            })),
          });
        }
        state.attributes = values;
      }
    } else {
      if (!state.thermalClass)
        throw invalid(
          'Préciser Chaud ou Froid pour un type saisi librement',
          'thermal_class_required',
        );
      if (input.attributes && Object.keys(input.attributes).length > 0)
        throw invalid(
          'Les caractéristiques dépendent d’un type du catalogue',
          'attributes_without_type',
        );
      state.attributes = {};
    }
    if (state.brandId && state.brandId !== current.brandId)
      await this.brands.getSelectable(state.brandId);
    return state;
  }

  private async setArchived(
    access: OrganizationAccess,
    id: string,
    userId: string,
    archived: boolean,
  ): Promise<EquipmentDto> {
    const current = await this.find(id);
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.equipment.updateMany({
        where: { id, archivedAt: archived ? null : { not: null } },
        data: {
          archivedAt: archived ? new Date() : null,
          version: { increment: 1 },
        },
      });
      if (count !== 1)
        throw archived
          ? conflict(
              'Cet équipement est déjà archivé',
              'equipment_already_archived',
            )
          : conflict(
              'Cet équipement n’est pas archivé',
              'equipment_not_archived',
            );
      await this.addEvent(
        tx,
        current,
        archived ? 'ARCHIVED' : 'RESTORED',
        userId,
      );
      await this.audit.record(
        {
          action: archived
            ? AuditAction.EquipmentArchived
            : AuditAction.EquipmentRestored,
          resourceType: AuditResource.Equipment,
          resourceId: id,
          actorUserId: userId,
          organizationId: current.organizationId,
        },
        tx,
      );
    });
    return this.get(access, id);
  }

  private async library(id: string): Promise<LibraryWithEstablishment> {
    const library = await this.prisma.client.library.findUnique({
      where: { id },
      select: LIBRARY_SELECT,
    });
    if (!library) throw OUT_OF_SCOPE('library');
    return library;
  }
}
