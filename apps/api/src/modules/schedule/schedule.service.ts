import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import {
  OrganizationAccessService,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import type { ScheduleDto, ScheduleItemDto } from './dto/schedule.dto.js';

/** Un rendez-vous commencé depuis moins longtemps reste affiché (réparation en cours de créneau, retard). */
const KEEP_STARTED_MS = 4 * 3_600_000;
const MAX_ITEMS = 200;

const REQUEST_SELECT = {
  id: true,
  equipmentSnapshot: true,
  establishmentSnapshot: true,
} satisfies Prisma.ServiceRequestSelect;

type RequestRow = Prisma.ServiceRequestGetPayload<{
  select: typeof REQUEST_SELECT;
}>;

/**
 * Planning (F18, F21) : rendez-vous à venir du restaurateur ou du technicien, lecture seule sous RLS.
 * - Demande planifiée : envoyée ou acceptée, arrivée pas encore validée, à sa date souhaitée.
 * - Réparation : devis planifié (créneau choisi), intervention pas encore démarrée.
 * Les données viennent des instantanés pris à l'envoi de la demande (le technicien ne lit ni l'établissement ni
 * l'équipement). Aucune écriture : les tables restent celles des modules requests, dispatch et quotes.
 */
@Injectable()
export class ScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: OrganizationAccessService,
  ) {}

  async forCustomer(
    access: OrganizationAccess,
    userId: string,
    now = new Date(),
  ): Promise<ScheduleDto> {
    const establishments = await this.access.accessibleEstablishmentIds(
      access,
      userId,
    );
    const scope: Prisma.ServiceRequestWhereInput = {
      organizationId: access.organization.id,
      deletedAt: null,
      ...(establishments ? { establishmentId: { in: establishments } } : {}),
    };
    return this.read(now, scope, {});
  }

  async forTechnician(userId: string, now = new Date()): Promise<ScheduleDto> {
    return this.read(now, {}, { technicianUserId: userId });
  }

  private async read(
    now: Date,
    scope: Prisma.ServiceRequestWhereInput,
    technician: { technicianUserId?: string },
  ): Promise<ScheduleDto> {
    const since = new Date(now.getTime() - KEEP_STARTED_MS);
    const [requests, repairs] = await Promise.all([
      this.prisma.client.serviceRequest.findMany({
        where: {
          ...scope,
          urgency: 'SCHEDULED',
          scheduledFor: { gte: since },
          // Tant que personne n'a accepté, le technicien n'a rien à voir ; le restaurateur voit sa date
          status: technician.technicianUserId
            ? 'ASSIGNED'
            : { in: ['SUBMITTED', 'ASSIGNED'] },
          ...(technician.technicianUserId
            ? {
                assignments: {
                  some: {
                    ...technician,
                    status: 'ACTIVE',
                    arrivalConfirmedAt: null,
                  },
                },
              }
            : {}),
        },
        select: {
          ...REQUEST_SELECT,
          scheduledFor: true,
          assignments: {
            where: { status: 'ACTIVE', ...technician },
            select: { id: true },
            take: 1,
          },
        },
        orderBy: [{ scheduledFor: 'asc' }, { id: 'asc' }],
        take: MAX_ITEMS,
      }),
      this.prisma.client.quote.findMany({
        where: {
          ...technician,
          status: 'SCHEDULED',
          chosenSlot: { endsAt: { gte: now } },
          intervention: { is: null },
          assignment: { status: 'ACTIVE' },
          serviceRequest: scope,
        },
        select: {
          assignmentId: true,
          chosenSlot: { select: { startsAt: true, endsAt: true } },
          serviceRequest: { select: REQUEST_SELECT },
        },
        take: MAX_ITEMS,
      }),
    ]);

    const items: ScheduleItemDto[] = [
      ...requests.map((request) =>
        item(request, {
          kind: 'INTERVENTION',
          startsAt: request.scheduledFor!,
          endsAt: null,
          assignmentId: request.assignments[0]?.id ?? null,
        }),
      ),
      ...repairs.flatMap((quote) =>
        quote.chosenSlot
          ? [
              item(quote.serviceRequest, {
                kind: 'REPAIR',
                startsAt: quote.chosenSlot.startsAt,
                endsAt: quote.chosenSlot.endsAt,
                assignmentId: quote.assignmentId,
              }),
            ]
          : [],
      ),
    ];
    items.sort(
      (a, b) =>
        a.starts_at.localeCompare(b.starts_at) ||
        a.service_request_id.localeCompare(b.service_request_id),
    );
    return { items: items.slice(0, MAX_ITEMS) };
  }
}

function item(
  request: RequestRow,
  event: {
    kind: ScheduleItemDto['kind'];
    startsAt: Date;
    endsAt: Date | null;
    assignmentId: string | null;
  },
): ScheduleItemDto {
  const equipment = (request.equipmentSnapshot ?? {}) as {
    display_name?: string;
  };
  const place = (request.establishmentSnapshot ?? {}) as {
    name?: string;
    city?: string;
  };
  return {
    kind: event.kind,
    starts_at: event.startsAt.toISOString(),
    ends_at: event.endsAt?.toISOString() ?? null,
    service_request_id: request.id,
    assignment_id: event.assignmentId,
    equipment_name: equipment.display_name ?? 'Équipement',
    establishment_name: place.name ?? '',
    city: place.city ?? '',
  };
}
