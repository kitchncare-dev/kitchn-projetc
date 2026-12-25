import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import {
  OrganizationAccessService,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import type {
  OngoingInterventionsDto,
  ScheduleDto,
  ScheduleItemDto,
} from './dto/schedule.dto.js';
import { ongoingStep, stepNeedsDecision } from './ongoing-rules.js';

/** Un rendez-vous commencé depuis moins longtemps reste affiché (réparation en cours de créneau, retard). */
const KEEP_STARTED_MS = 4 * 3_600_000;
const MAX_ITEMS = 200;
/** Interventions en cours lues au plus (accueil). */
const MAX_ONGOING = 50;
const QUOTE_APPROVE = 'quote.approve';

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
    return this.read(now, await this.customerScope(access, userId), {});
  }

  /**
   * Interventions en cours du restaurateur (accueil) : acceptées et pas terminées. Une seule lecture, assez légère
   * pour être refaite pendant que l'écran est ouvert.
   */
  async ongoingForCustomer(
    access: OrganizationAccess,
    userId: string,
    now = new Date(),
  ): Promise<OngoingInterventionsDto> {
    const rows = await this.prisma.client.assignment.findMany({
      where: {
        organizationId: access.organization.id,
        status: 'ACTIVE',
        serviceRequest: {
          ...(await this.customerScope(access, userId)),
          status: { in: ['ASSIGNED', 'IN_PROGRESS'] },
        },
      },
      select: {
        travelStartedAt: true,
        arrivalConfirmedAt: true,
        expectedArrivalAt: true,
        technicianUser: { select: { firstName: true, lastName: true } },
        serviceRequest: {
          select: { ...REQUEST_SELECT, urgency: true, scheduledFor: true },
        },
        diagnosticReport: { select: { id: true } },
        intervention: { select: { status: true } },
        quote: {
          select: {
            status: true,
            decisionDeadline: true,
            schedulingDeadline: true,
            customerSlotStartsAt: true,
            chosenSlot: { select: { endsAt: true } },
            versions: {
              orderBy: { number: 'desc' },
              take: 1,
              select: { slots: { select: { id: true }, take: 1 } },
            },
          },
        },
      },
      orderBy: [{ assignedAt: 'desc' }, { id: 'asc' }],
      take: MAX_ONGOING,
    });
    const planningSince = new Date(now.getTime() - KEEP_STARTED_MS);
    const canDecide = access.permissions.has(QUOTE_APPROVE);
    const items = rows.flatMap((row) => {
      const { quote, serviceRequest: request } = row;
      const step = ongoingStep(
        {
          scheduledFor:
            request.urgency === 'SCHEDULED' ? request.scheduledFor : null,
          travelStartedAt: row.travelStartedAt,
          arrivalConfirmedAt: row.arrivalConfirmedAt,
          diagnosed: row.diagnosticReport !== null,
          quote: quote && {
            status: quote.status,
            decisionDeadline: quote.decisionDeadline,
            // Il a proposé son créneau : c'est au technicien de répondre, même si d'autres restent à choisir
            hasSlots:
              (quote.versions[0]?.slots.length ?? 0) > 0 &&
              quote.customerSlotStartsAt === null,
            slotEndsAt: quote.chosenSlot?.endsAt ?? null,
          },
          repairStarted: row.intervention !== null,
        },
        now,
        planningSince,
      );
      if (!step) return [];
      const deadline =
        step === 'QUOTE_TO_DECIDE'
          ? quote?.decisionDeadline
          : step === 'SLOT_TO_CHOOSE'
            ? quote?.schedulingDeadline
            : null;
      return [
        {
          service_request_id: request.id,
          step,
          action_required: canDecide && stepNeedsDecision(step),
          expected_arrival_at:
            step === 'ON_THE_WAY'
              ? (row.expectedArrivalAt?.toISOString() ?? null)
              : null,
          deadline: deadline?.toISOString() ?? null,
          equipment_name: names(request).equipment,
          establishment_name: names(request).establishment,
          technician: {
            first_name: row.technicianUser.firstName,
            last_name: row.technicianUser.lastName,
          },
        },
      ];
    });
    // Tri stable : à rang égal, l'ordre de la base (la plus récente d'abord) est gardé
    items.sort((a, b) => Number(b.action_required) - Number(a.action_required));
    return { items };
  }

  private async customerScope(
    access: OrganizationAccess,
    userId: string,
  ): Promise<Prisma.ServiceRequestWhereInput> {
    const establishments = await this.access.accessibleEstablishmentIds(
      access,
      userId,
    );
    return {
      organizationId: access.organization.id,
      deletedAt: null,
      ...(establishments ? { establishmentId: { in: establishments } } : {}),
    };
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

/** Noms lus dans les instantanés pris à l'envoi de la demande. */
function names(request: RequestRow) {
  const equipment = (request.equipmentSnapshot ?? {}) as {
    display_name?: string;
  };
  const place = (request.establishmentSnapshot ?? {}) as {
    name?: string;
    city?: string;
  };
  return {
    equipment: equipment.display_name ?? 'Équipement',
    establishment: place.name ?? '',
    city: place.city ?? '',
  };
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
  const { equipment, establishment, city } = names(request);
  return {
    kind: event.kind,
    starts_at: event.startsAt.toISOString(),
    ends_at: event.endsAt?.toISOString() ?? null,
    service_request_id: request.id,
    assignment_id: event.assignmentId,
    equipment_name: equipment,
    establishment_name: establishment,
    city,
  };
}
