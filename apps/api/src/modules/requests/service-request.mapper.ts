import type { Prisma } from '../../generated/prisma/client.js';
import { MEDIA_STATE_SELECT, mediaState } from '../files/files.service.js';
import type {
  ServiceRequestAttachmentDto,
  ServiceRequestDto,
  ServiceRequestSummaryDto,
  StatusHistoryEntryDto,
} from './dto/service-request.dto.js';

export const REQUEST_CREATE = 'request.create';
export const REQUEST_READ = 'request.read';
export const REQUEST_CANCEL = 'request.cancel';

/** Relations chargées avec une demande pour la liste. */
export const SUMMARY_INCLUDE = {
  establishment: { select: { id: true, name: true } },
  equipment: {
    select: {
      id: true,
      name: true,
      customTypeName: true,
      thermalClass: true,
      equipmentType: { select: { name: true } },
    },
  },
  createdBy: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
  // Dernier passage à « terminée » ou « annulée » : date de clôture affichée dans la liste
  statusHistory: {
    where: { toStatus: { in: ['COMPLETED', 'CANCELLED'] } },
    orderBy: { occurredAt: 'desc' },
    take: 1,
    select: { occurredAt: true },
  },
} satisfies Prisma.ServiceRequestInclude;

/** Relations chargées avec une demande pour son détail. */
export const DETAIL_INCLUDE = {
  ...SUMMARY_INCLUDE,
  cancelledBy: { select: { id: true, firstName: true, lastName: true } },
  assignments: {
    where: { status: { in: ['ACTIVE', 'COMPLETED'] } },
    select: {
      id: true,
      assignedAt: true,
      travelStartedAt: true,
      arrivedAt: true,
      expectedArrivalAt: true,
      lateSince: true,
      status: true,
      technicianProfileId: true,
      technicianUser: { select: { id: true, firstName: true, lastName: true } },
    },
  },
  dispatchRounds: {
    where: { closedAt: null },
    select: {
      number: true,
      zone: true,
      priceIncreased: true,
      startedAt: true,
      endsAt: true,
    },
  },
  attachments: {
    where: { archivedAt: null },
    include: {
      file: {
        select: {
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          ...MEDIA_STATE_SELECT,
        },
      },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.ServiceRequestInclude;

export type SummaryRow = Prisma.ServiceRequestGetPayload<{
  include: typeof SUMMARY_INCLUDE;
}>;
export type DetailRow = Prisma.ServiceRequestGetPayload<{
  include: typeof DETAIL_INCLUDE;
}>;
type AttachmentRow = DetailRow['attachments'][number];

/**
 * Actions permises (le front n'en déduit aucune) : un brouillon se modifie, se complète, s'envoie et s'annule ;
 * une demande envoyée ne peut plus qu'être annulée (tant qu'aucun technicien n'est engagé : F14). Aucune écriture
 * dans une organisation suspendue.
 */
export function allowedActions(
  status: string,
  priceIncreaseStatus: string | null,
  permissions: ReadonlySet<string>,
  organizationSuspended: boolean,
  technicianLate = false,
): string[] {
  if (organizationSuspended) return [];
  const actions: string[] = [];
  if (status === 'DRAFT' && permissions.has(REQUEST_CREATE))
    actions.push('update', 'add_attachment', 'submit');
  if (
    priceIncreaseStatus === 'PROPOSED' &&
    (status === 'SUBMITTED' || status === 'NO_TECHNICIAN') &&
    permissions.has(REQUEST_CREATE)
  )
    actions.push('accept_price_increase', 'decline_price_increase');
  if (
    ['DRAFT', 'SUBMITTED', 'NO_TECHNICIAN'].includes(status) &&
    permissions.has(REQUEST_CANCEL)
  )
    actions.push('cancel');
  // R24 : technicien affecté en retard sur l'arrivée prévue : annulation sans frais
  if (
    status === 'ASSIGNED' &&
    technicianLate &&
    permissions.has(REQUEST_CANCEL)
  )
    actions.push('cancel');
  // Sans technicien : nouvelle recherche, frais recalculés (2026-12-10)
  if (status === 'NO_TECHNICIAN' && permissions.has(REQUEST_CREATE))
    actions.push('relaunch');
  // Supprimer : brouillon ou sans technicien, la demande disparaît des listes (annulée)
  if (
    ['DRAFT', 'NO_TECHNICIAN'].includes(status) &&
    permissions.has(REQUEST_CANCEL)
  )
    actions.push('delete');
  return actions;
}

/**
 * R24 : le technicien affecté n'est pas arrivé et l'heure d'arrivée prévue est (ou a été) dépassée. Le
 * restaurateur peut alors annuler sans frais.
 */
export function technicianLate(
  assignment:
    | {
        status: string;
        arrivedAt: Date | null;
        expectedArrivalAt: Date | null;
        lateSince: Date | null;
      }
    | undefined,
  now: Date,
): boolean {
  if (!assignment || assignment.status !== 'ACTIVE' || assignment.arrivedAt)
    return false;
  return (
    assignment.lateSince !== null ||
    (assignment.expectedArrivalAt !== null &&
      assignment.expectedArrivalAt <= now)
  );
}

/** Hausse d'un montant, arrondie à l'euro le plus proche (relance plus chère, F14). */
export function increasedFee(cents: number, percent: number): number {
  return Math.round((cents * (100 + percent)) / 10_000) * 100;
}

/** Nom affiché d'un équipement : son nom, sinon son type (catalogue ou saisi). */
export function equipmentDisplayName(equipment: SummaryRow['equipment']) {
  return (
    equipment.name ??
    equipment.equipmentType?.name ??
    equipment.customTypeName ??
    ''
  );
}

export function toSummaryDto(
  request: SummaryRow,
  actions: string[],
): ServiceRequestSummaryDto {
  return {
    id: request.id,
    organization_id: request.organizationId,
    establishment: {
      id: request.establishment.id,
      name: request.establishment.name,
    },
    equipment: {
      id: request.equipment.id,
      display_name: equipmentDisplayName(request.equipment),
      thermal_class: request.equipment.thermalClass,
    },
    urgency: request.urgency,
    scheduled_for: request.scheduledFor?.toISOString() ?? null,
    description: request.description,
    status: request.status,
    created_by: {
      id: request.createdBy.id,
      first_name: request.createdBy.firstName,
      last_name: request.createdBy.lastName,
    },
    submitted_at: request.submittedAt?.toISOString() ?? null,
    cancelled_at: request.cancelledAt?.toISOString() ?? null,
    closed_at:
      request.status === 'COMPLETED' || request.status === 'CANCELLED'
        ? (
            request.statusHistory[0]?.occurredAt ??
            request.cancelledAt ??
            request.updatedAt
          ).toISOString()
        : null,
    allowed_actions: actions,
    created_at: request.createdAt.toISOString(),
    updated_at: request.updatedAt.toISOString(),
  };
}

export function toAttachmentDto(
  attachment: AttachmentRow,
): ServiceRequestAttachmentDto {
  return {
    id: attachment.id,
    original_name: attachment.file.originalName,
    mime_type: attachment.file.mimeType,
    size_bytes: attachment.file.sizeBytes,
    expired: attachment.file.purgedAt !== null,
    ...mediaState(attachment.file),
    created_at: attachment.createdAt.toISOString(),
  };
}

export function toDetailDto(
  request: DetailRow,
  actions: string[],
): ServiceRequestDto {
  return Object.assign(toSummaryDto(request, actions), {
    attachments: request.attachments.map(toAttachmentDto),
    equipment_snapshot: request.equipmentSnapshot as Record<
      string,
      unknown
    > | null,
    establishment_snapshot: request.establishmentSnapshot as Record<
      string,
      unknown
    > | null,
    cancelled_by: request.cancelledBy
      ? {
          id: request.cancelledBy.id,
          first_name: request.cancelledBy.firstName,
          last_name: request.cancelledBy.lastName,
        }
      : null,
    cancel_reason: request.cancelReason,
    travel_fee_cents: request.travelFeeCents,
    currency: request.currency,
    pricing_snapshot: request.pricingSnapshot as Record<string, unknown> | null,
    price_increase: request.priceIncreaseStatus
      ? {
          status: request.priceIncreaseStatus,
          percent: request.priceIncreasePercent ?? 0,
          new_travel_fee_cents:
            request.priceIncreaseStatus === 'PROPOSED' &&
            request.travelFeeCents !== null
              ? increasedFee(
                  request.travelFeeCents,
                  request.priceIncreasePercent ?? 0,
                )
              : request.travelFeeCents,
        }
      : null,
    assignment: request.assignments[0]
      ? {
          id: request.assignments[0].id,
          assigned_at: request.assignments[0].assignedAt.toISOString(),
          technician: {
            id: request.assignments[0].technicianUser.id,
            first_name: request.assignments[0].technicianUser.firstName,
            last_name: request.assignments[0].technicianUser.lastName,
          },
          travel_started_at:
            request.assignments[0].travelStartedAt?.toISOString() ?? null,
          arrived_at: request.assignments[0].arrivedAt?.toISOString() ?? null,
          expected_arrival_at:
            request.assignments[0].expectedArrivalAt?.toISOString() ?? null,
          late_since: request.assignments[0].lateSince?.toISOString() ?? null,
        }
      : null,
    dispatch: request.dispatchRounds[0]
      ? {
          round: request.dispatchRounds[0].number,
          zone: request.dispatchRounds[0].zone,
          price_increased: request.dispatchRounds[0].priceIncreased,
          round_started_at: request.dispatchRounds[0].startedAt.toISOString(),
          round_ends_at: request.dispatchRounds[0].endsAt.toISOString(),
        }
      : null,
  });
}

export function toHistoryDto(entry: {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  actorUserId: string | null;
  reason: string | null;
  occurredAt: Date;
}): StatusHistoryEntryDto {
  return {
    id: entry.id,
    from_status: entry.fromStatus,
    to_status: entry.toStatus,
    actor_user_id: entry.actorUserId,
    reason: entry.reason,
    occurred_at: entry.occurredAt.toISOString(),
  };
}
