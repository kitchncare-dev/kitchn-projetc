import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import type {
  DeclareHistoryEntryDto,
  HistoryEntryDto,
  HistoryQueryDto,
} from './dto/history.dto.js';
import { formatDate, parseDate, truncateDate } from './equipment-fields.js';
import { EQUIPMENT_MANAGE, EquipmentService } from './equipment.service.js';

const ENTRY_INCLUDE = {
  document: {
    select: {
      id: true,
      kind: true,
      title: true,
      file: { select: { originalName: true } },
    },
  },
} satisfies Prisma.EquipmentHistoryEntryInclude;

type EntryRow = Prisma.EquipmentHistoryEntryGetPayload<{
  include: typeof ENTRY_INCLUDE;
}>;

const invalid = (detail: string, code: string) =>
  new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, detail, code);
const conflict = (detail: string, code: string) =>
  new ApiException(HttpStatus.CONFLICT, detail, code);
const ARCHIVED = () =>
  conflict(
    'Cet équipement est archivé : le restaurer avant de modifier son historique',
    'equipment_archived',
  );

/** Seule action possible sur une entrée : retirer une déclaration (jamais une entrée vérifiée). */
function allowedActions(
  entry: EntryRow,
  canManage: boolean,
  equipmentArchived: boolean,
): string[] {
  return canManage &&
    !equipmentArchived &&
    entry.source === 'DECLARED' &&
    !entry.withdrawnAt
    ? ['withdraw']
    : [];
}

function toDto(
  entry: EntryRow,
  canManage: boolean,
  equipmentArchived: boolean,
): HistoryEntryDto {
  return {
    id: entry.id,
    equipment_id: entry.equipmentId,
    source: entry.source,
    kind: entry.kind,
    occurred_on: formatDate(entry.occurredOn),
    occurred_on_precision: entry.occurredOnPrecision,
    description: entry.description,
    replaced_parts: entry.replacedParts,
    intervention_id: entry.interventionId,
    document: entry.document
      ? {
          id: entry.document.id,
          kind: entry.document.kind,
          title: entry.document.title,
          original_name: entry.document.file.originalName,
        }
      : null,
    withdrawn_at: entry.withdrawnAt?.toISOString() ?? null,
    withdrawal_reason: entry.withdrawalReason,
    created_by: entry.createdById,
    created_at: entry.createdAt.toISOString(),
    allowed_actions: allowedActions(entry, canManage, equipmentArchived),
  };
}

/**
 * Historique technique d'un équipement (F09) : pannes, réparations, entretiens, pièces changées.
 * Séparé de l'historique des modifications (equipment_events). Une entrée n'est jamais réécrite : une
 * déclaration erronée est retirée avec un motif (puis redéclarée) ; les entrées VERIFIED viendront des
 * interventions (F16) et ne se retirent pas. Ajout et retrait sont notés dans l'historique des modifications.
 */
@Injectable()
export class EquipmentHistoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly equipment: EquipmentService,
  ) {}

  async list(
    access: OrganizationAccess,
    equipmentId: string,
    query: HistoryQueryDto,
    page: Page,
  ): Promise<Paginated<HistoryEntryDto>> {
    const equipment = await this.equipment.find(equipmentId);
    const where: Prisma.EquipmentHistoryEntryWhereInput = {
      equipmentId,
      source: query.source,
      kind: query.kind,
      withdrawnAt: query.include_withdrawn ? undefined : null,
    };
    const [items, total] = await Promise.all([
      this.prisma.client.equipmentHistoryEntry.findMany({
        where,
        include: ENTRY_INCLUDE,
        // Du plus récent au plus ancien ; dates inconnues à la fin
        orderBy: [
          { occurredOn: { sort: 'desc', nulls: 'last' } },
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        ...page,
      }),
      this.prisma.client.equipmentHistoryEntry.count({ where }),
    ]);
    const canManage = access.permissions.has(EQUIPMENT_MANAGE);
    return {
      items: items.map((item) =>
        toDto(item, canManage, equipment.archivedAt !== null),
      ),
      total,
    };
  }

  async declare(
    access: OrganizationAccess,
    equipmentId: string,
    input: DeclareHistoryEntryDto,
    userId: string,
    today: Date = new Date(),
  ): Promise<HistoryEntryDto> {
    const equipment = await this.equipment.find(equipmentId);
    if (equipment.archivedAt) throw ARCHIVED();

    let occurredOn: Date | null = null;
    let precision: 'DAY' | 'MONTH' | 'YEAR' | null = null;
    if (input.occurred_on) {
      precision = input.occurred_on_precision ?? 'DAY';
      occurredOn = truncateDate(
        parseDate(input.occurred_on, 'occurred_on'),
        precision,
      );
      if (occurredOn.getTime() > today.getTime())
        throw invalid(
          'Un événement de l’historique ne peut pas être dans le futur',
          'occurred_on_in_future',
        );
    } else if (input.occurred_on_precision) {
      throw invalid(
        'La précision de date demande une date (occurred_on)',
        'occurred_on_precision_without_date',
      );
    }

    if (input.document_id) {
      const document = await this.prisma.client.equipmentDocument.findFirst({
        where: { id: input.document_id, equipmentId, archivedAt: null },
        select: { id: true },
      });
      if (!document)
        throw invalid(
          'Document introuvable pour cet équipement',
          'unknown_document',
        );
    }

    const entry = await this.prisma.client.$transaction(async (tx) => {
      const created = await tx.equipmentHistoryEntry.create({
        data: {
          organizationId: equipment.organizationId,
          equipmentId,
          source: 'DECLARED',
          kind: input.kind,
          occurredOn,
          occurredOnPrecision: precision,
          description: input.description,
          replacedParts: input.replaced_parts ?? null,
          documentId: input.document_id ?? null,
          createdById: userId,
        },
        include: ENTRY_INCLUDE,
      });
      await this.equipment.addEvent(
        tx,
        equipment,
        'HISTORY_ENTRY_ADDED',
        userId,
        {
          entry_id: created.id,
          kind: created.kind,
          occurred_on: formatDate(created.occurredOn),
        },
      );
      return created;
    });
    return toDto(entry, access.permissions.has(EQUIPMENT_MANAGE), false);
  }

  /**
   * Entrée VERIFIED constatée par une intervention de la plateforme (F16), dans la transaction de clôture
   * (contexte système « interventions ») : jamais retirée.
   */
  async recordVerified(
    tx: Tx,
    input: {
      organizationId: string;
      equipmentId: string;
      kind: 'REPAIR' | 'PART_REPLACEMENT' | 'BREAKDOWN';
      occurredOn: Date;
      description: string;
      replacedParts: string | null;
      interventionId: string | null;
      createdById: string;
    },
  ): Promise<void> {
    await tx.equipmentHistoryEntry.create({
      data: {
        organizationId: input.organizationId,
        equipmentId: input.equipmentId,
        source: 'VERIFIED',
        kind: input.kind,
        occurredOn: input.occurredOn,
        occurredOnPrecision: 'DAY',
        description: input.description.slice(0, 2000),
        replacedParts: input.replacedParts?.slice(0, 1000) ?? null,
        interventionId: input.interventionId,
        createdById: input.createdById,
      },
    });
  }

  /** Retire une déclaration erronée : elle reste visible (include_withdrawn) avec son motif. */
  async withdraw(
    access: OrganizationAccess,
    equipmentId: string,
    entryId: string,
    reason: string,
    userId: string,
  ): Promise<HistoryEntryDto> {
    const equipment = await this.equipment.find(equipmentId);
    if (equipment.archivedAt) throw ARCHIVED();
    const current = await this.prisma.client.equipmentHistoryEntry.findFirst({
      where: { id: entryId, equipmentId },
      select: { id: true, source: true, kind: true },
    });
    if (!current) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Entrée d’historique introuvable',
        'history_entry_not_found',
      );
    }
    if (current.source !== 'DECLARED')
      throw conflict(
        'Une entrée vérifiée par une intervention ne se retire pas',
        'verified_entry_locked',
      );
    const entry = await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.equipmentHistoryEntry.updateMany({
        where: { id: entryId, withdrawnAt: null },
        data: {
          withdrawnAt: new Date(),
          withdrawnById: userId,
          withdrawalReason: reason,
        },
      });
      if (count !== 1)
        throw conflict(
          'Cette entrée est déjà retirée',
          'history_entry_already_withdrawn',
        );
      await this.equipment.addEvent(
        tx,
        equipment,
        'HISTORY_ENTRY_WITHDRAWN',
        userId,
        { entry_id: entryId, kind: current.kind, reason },
      );
      return tx.equipmentHistoryEntry.findUniqueOrThrow({
        where: { id: entryId },
        include: ENTRY_INCLUDE,
      });
    });
    return toDto(entry, access.permissions.has(EQUIPMENT_MANAGE), false);
  }
}
