import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { asDispatchSystem } from '../../core/database/request-context.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { StartCodesService } from './start-codes.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  OrganizationAccessService,
  OUT_OF_SCOPE,
  TEAM_MANAGE,
} from '../organizations/organization-access.service.js';
import { ServiceRequestsService } from '../requests/service-requests.service.js';
import { TechnicianCoverageService } from '../technicians/technician-coverage.service.js';
import { equipmentOf } from './dispatch.service.js';
import type { OfferDto, OfferQueryDto, TeamOfferDto } from './dto/offer.dto.js';
import { scheduleConflict } from './dispatch-plan.js';

type OfferRow = Prisma.TechnicianOfferGetPayload<object>;
/** Proposition atteinte par l'utilisateur : la sienne, ou celle d'un technicien de l'équipe qu'il gère (R14). */
interface ReachedOffer {
  offer: OfferRow;
  /** Compte du technicien à qui la proposition est adressée */
  technicianUserId: string;
  /** L'utilisateur agit pour un technicien de son équipe */
  onBehalf: boolean;
}
type RoundRow = { id: string; zone: string; priceIncreased: boolean };

const REQUEST_FIELDS = {
  id: true,
  organizationId: true,
  status: true,
  urgency: true,
  scheduledFor: true,
  description: true,
  currency: true,
  equipmentSnapshot: true,
  establishmentSnapshot: true,
  createdBy: { select: { id: true, email: true, firstName: true } },
} satisfies Prisma.ServiceRequestSelect;
type RequestRow = Prisma.ServiceRequestGetPayload<{
  select: typeof REQUEST_FIELDS;
}>;

/** Champs de l'équipement montrés avant acceptation (la fiche complète ensuite). */
const EQUIPMENT_PREVIEW = [
  'display_name',
  'thermal_class',
  'equipment_type',
  'custom_type_name',
  'brand',
  'custom_brand_name',
  'model',
  'power_kw',
  'known_issues',
  'issue_frequency',
  'attributes',
] as const;

const UNAVAILABLE = () =>
  new ApiException(
    HttpStatus.CONFLICT,
    'Cette demande n’est plus disponible',
    'offer_not_available',
  );

function toOfferDto(
  offer: OfferRow,
  request: RequestRow,
  round: RoundRow,
  assignmentId: string | null = null,
): OfferDto {
  const accepted = offer.status === 'ACCEPTED';
  const equipment = (request.equipmentSnapshot ?? {}) as Record<
    string,
    unknown
  >;
  const place = (request.establishmentSnapshot ?? {}) as Record<
    string,
    string | null
  >;
  const reveal = (key: string) => (accepted ? (place[key] ?? null) : null);
  return {
    id: offer.id,
    status: offer.status,
    service_request_id: request.id,
    urgency: request.urgency,
    scheduled_for: request.scheduledFor?.toISOString() ?? null,
    description: request.description,
    equipment: accepted
      ? equipment
      : Object.fromEntries(
          EQUIPMENT_PREVIEW.filter((key) => key in equipment).map((key) => [
            key,
            equipment[key],
          ]),
        ),
    place: {
      city: place.city ?? '',
      postal_code: place.postal_code ?? '',
      name: reveal('name'),
      address_line1: reveal('address_line1'),
      address_line2: reveal('address_line2'),
      contact_name: reveal('contact_name'),
      contact_phone: reveal('contact_phone'),
      access_instructions: reveal('access_instructions'),
      // Type de lieu : utile pour décider, montré avant l'acceptation (n'identifie pas le client)
      kind: (place.kind as string | null | undefined) ?? null,
    },
    distance_km:
      offer.distanceM === null ? null : Math.round(offer.distanceM / 100) / 10,
    travel_fee_cents: offer.travelFeeCents,
    technician_fee_cents: offer.technicianFeeCents ?? offer.travelFeeCents,
    currency: request.currency ?? 'EUR',
    zone: offer.zone ?? round.zone,
    price_increased: round.priceIncreased,
    offered_at: offer.createdAt.toISOString(),
    responded_at: offer.respondedAt?.toISOString() ?? null,
    assignment_id: accepted ? assignmentId : null,
    allowed_actions:
      offer.status === 'PENDING' && request.status === 'SUBMITTED'
        ? ['accept', 'decline']
        : [],
  };
}

/**
 * Propositions vues par le technicien (F14) : liste, détail (sans adresse ni contact avant acceptation),
 * acceptation (le premier qui accepte obtient la demande, R07) et refus.
 */
@Injectable()
export class OffersService {
  private readonly logger = new Logger(OffersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly requests: ServiceRequestsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly startCodes: StartCodesService,
    private readonly coverage: TechnicianCoverageService,
    private readonly access: OrganizationAccessService,
  ) {}

  async listMine(
    userId: string,
    query: OfferQueryDto,
    page: Page,
  ): Promise<Paginated<OfferDto>> {
    const profile = await this.prisma.client.technicianProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profile) return { items: [], total: 0 };
    const where: Prisma.TechnicianOfferWhereInput = {
      technicianProfileId: profile.id,
      status: query.status ?? 'PENDING',
    };
    const [offers, total] = await Promise.all([
      this.prisma.client.technicianOffer.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...page,
      }),
      this.prisma.client.technicianOffer.count({ where }),
    ]);
    const [{ requests, rounds }, assignments] = await Promise.all([
      this.contextOf(offers),
      this.assignmentsOf(offers, userId),
    ]);
    return {
      items: offers.flatMap((offer) => {
        const request = requests.get(offer.serviceRequestId);
        const round = rounds.get(offer.dispatchRoundId);
        return request && round
          ? [
              toOfferDto(
                offer,
                request,
                round,
                assignments.get(offer.serviceRequestId) ?? null,
              ),
            ]
          : [];
      }),
      total,
    };
  }

  /**
   * Demandes en attente proposées aux techniciens de l'équipe (R14), une ligne par demande avec ses destinataires :
   * celui qui gère l'équipe accepte la proposition de l'un d'eux pour la lui attribuer.
   */
  async listTeam(organizationId: string): Promise<TeamOfferDto[]> {
    const offers = await this.prisma.client.technicianOffer.findMany({
      where: {
        technicianOrganizationId: organizationId,
        status: 'PENDING',
        technicianProfile: { leftTeamAt: null },
      },
      include: {
        technicianProfile: {
          select: {
            id: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 300,
    });
    if (!offers.length) return [];
    const [{ requests, rounds }, presence] = await Promise.all([
      this.contextOf(offers),
      this.coverage.presence([
        ...new Set(offers.map((offer) => offer.technicianProfileId)),
      ]),
    ]);
    const groups = new Map<string, TeamOfferDto>();
    for (const row of offers) {
      const { technicianProfile, ...offer } = row;
      const request = requests.get(offer.serviceRequestId);
      const round = rounds.get(offer.dispatchRoundId);
      if (!request || !round || request.status !== 'SUBMITTED') continue;
      const group = groups.get(offer.serviceRequestId) ?? {
        offer: toOfferDto(offer, request, round),
        recipients: [],
      };
      group.recipients.push({
        offer_id: offer.id,
        technician_profile_id: technicianProfile.id,
        first_name: technicianProfile.user.firstName,
        last_name: technicianProfile.user.lastName,
        online: presence.get(technicianProfile.id)?.online ?? false,
        distance_km:
          offer.distanceM === null
            ? null
            : Math.round(offer.distanceM / 100) / 10,
        technician_fee_cents: offer.technicianFeeCents ?? offer.travelFeeCents,
      });
      groups.set(offer.serviceRequestId, group);
    }
    return [...groups.values()];
  }

  async get(offerId: string, userId: string): Promise<OfferDto> {
    const { offer, technicianUserId } = await this.reach(offerId, userId);
    const [{ requests, rounds }, assignments] = await Promise.all([
      this.contextOf([offer]),
      this.assignmentsOf([offer], technicianUserId),
    ]);
    const request = requests.get(offer.serviceRequestId);
    const round = rounds.get(offer.dispatchRoundId);
    if (!request || !round) throw OUT_OF_SCOPE('technician_offer');
    return toOfferDto(
      offer,
      request,
      round,
      assignments.get(offer.serviceRequestId) ?? null,
    );
  }

  /** Acceptation : affectation atomique (verrou de la demande + index unique), autres propositions « prises ». */
  /**
   * Débuts des interventions planifiées encore ouvertes du technicien : demande planifiée dès l'envoi, ou devis
   * planifié (créneau choisi). Une affectation terminée ne compte plus.
   */
  async plannedStarts(technicianProfileId: string): Promise<Date[]> {
    const active = await this.prisma.client.assignment.findMany({
      where: { technicianProfileId, status: 'ACTIVE' },
      select: {
        serviceRequest: { select: { urgency: true, scheduledFor: true } },
        quote: {
          select: {
            status: true,
            chosenSlot: { select: { startsAt: true } },
          },
        },
      },
    });
    const starts: Date[] = [];
    for (const assignment of active) {
      const request = assignment.serviceRequest;
      if (request.urgency === 'SCHEDULED' && request.scheduledFor)
        starts.push(request.scheduledFor);
      if (
        assignment.quote?.status === 'SCHEDULED' &&
        assignment.quote.chosenSlot
      )
        starts.push(assignment.quote.chosenSlot.startsAt);
    }
    return starts;
  }

  /**
   * Acceptation par le technicien, ou par le propriétaire de son équipe qui la lui attribue (R14) : l'affectation est
   * toujours au nom du technicien à qui la proposition est adressée (frais et distance inchangés).
   */
  async accept(offerId: string, userId: string): Promise<OfferDto> {
    const { offer, technicianUserId, onBehalf } = await this.reach(
      offerId,
      userId,
    );
    const profile =
      await this.prisma.client.technicianProfile.findUniqueOrThrow({
        where: { id: offer.technicianProfileId },
        select: { verificationStatus: true, leftTeamAt: true },
      });
    if (profile.verificationStatus !== 'ACCEPTED' || profile.leftTeamAt)
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        onBehalf
          ? 'Ce technicien ne peut pas recevoir de mission (dossier non validé ou retiré de l’équipe)'
          : 'Votre dossier technicien doit être validé pour accepter une demande',
        'technician_not_verified',
      );

    // Planning (R08, R09) : interventions planifiées encore ouvertes du technicien, lues avec ses droits
    const [target, planned] = await Promise.all([
      // Demande pas encore affectée : invisible du technicien, lue par la diffusion
      asDispatchSystem(
        async () =>
          await this.prisma.client.serviceRequest.findUnique({
            where: { id: offer.serviceRequestId },
            select: { urgency: true, scheduledFor: true },
          }),
      ),
      this.plannedStarts(offer.technicianProfileId),
    ]);
    if (target && scheduleConflict(target, planned, new Date()))
      throw new ApiException(
        HttpStatus.CONFLICT,
        onBehalf
          ? 'Ce technicien a une intervention planifiée qui empêche de lui attribuer cette demande'
          : target.urgency === 'SCHEDULED'
            ? 'Vous avez déjà une intervention planifiée sur cette demi-journée'
            : 'Vous avez une intervention planifiée à venir : vous ne pouvez pas prendre d’autre demande avant de l’avoir clôturée',
        'technician_schedule_conflict',
      );

    const request = await asDispatchSystem(
      async () =>
        await this.prisma.client
          .$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM app.service_requests WHERE id = ${offer.serviceRequestId}::uuid FOR UPDATE`;
            const current = await tx.technicianOffer.findUniqueOrThrow({
              where: { id: offerId },
              select: { status: true },
            });
            if (current.status !== 'PENDING') throw UNAVAILABLE();
            // Accepter engage le technicien : il doit être en ligne (2026-12-10)
            const presence = await this.coverage.presence([
              offer.technicianProfileId,
            ]);
            if (!presence.get(offer.technicianProfileId)?.online)
              throw new ApiException(
                HttpStatus.CONFLICT,
                onBehalf
                  ? 'Ce technicien est hors ligne : il doit être en ligne pour que vous lui attribuiez la demande'
                  : 'Passez en ligne pour accepter cette demande',
                'technician_offline',
              );
            const target = await tx.serviceRequest.findUniqueOrThrow({
              where: { id: offer.serviceRequestId },
              select: REQUEST_FIELDS,
            });
            if (
              !(await this.requests.markAssigned(tx, target, technicianUserId))
            )
              throw UNAVAILABLE();
            const now = new Date();
            const assignment = await tx.assignment.create({
              data: {
                organizationId: offer.organizationId,
                serviceRequestId: offer.serviceRequestId,
                offerId,
                technicianProfileId: offer.technicianProfileId,
                technicianOrganizationId: offer.technicianOrganizationId,
                technicianUserId,
                technicianFeeCents:
                  offer.technicianFeeCents ?? offer.travelFeeCents,
              },
            });
            // Code à 4 chiffres pour valider l'arrivée sans attendre 10 min (lu par le restaurateur seulement)
            await this.startCodes.create(tx, assignment);
            await this.audit.record(
              {
                action: AuditAction.AssignmentCreated,
                resourceType: AuditResource.Assignment,
                resourceId: assignment.id,
                organizationId: offer.organizationId,
                actorUserId: userId,
                after: {
                  service_request_id: offer.serviceRequestId,
                  offer_id: offerId,
                  technician_profile_id: offer.technicianProfileId,
                  technician_organization_id: offer.technicianOrganizationId,
                  ...(onBehalf ? { assigned_by_team_manager: true } : {}),
                },
              },
              tx,
            );
            await tx.technicianOffer.update({
              where: { id: offerId },
              data: { status: 'ACCEPTED', respondedAt: now },
            });
            await tx.technicianOffer.updateMany({
              where: {
                serviceRequestId: offer.serviceRequestId,
                status: 'PENDING',
              },
              data: { status: 'TAKEN' },
            });
            await tx.dispatchRound.updateMany({
              where: {
                serviceRequestId: offer.serviceRequestId,
                closedAt: null,
              },
              data: { closedAt: now, outcome: 'ACCEPTED' },
            });
            return target;
          })
          .catch((error: unknown) => {
            // Deux acceptations simultanées : l'index unique des affectations départage
            if ((error as { code?: string } | null)?.code === 'P2002')
              throw UNAVAILABLE();
            throw error;
          }),
    );

    const technician = await this.prisma.client.user.findUniqueOrThrow({
      where: { id: technicianUserId },
      select: { id: true, email: true, firstName: true, lastName: true },
    });
    try {
      await this.notifications.notify(request.createdBy, {
        type: 'service_request.assigned',
        title: 'Un technicien a accepté votre demande',
        body: `${technician.firstName} ${technician.lastName.slice(0, 1)}. a accepté votre demande pour « ${equipmentOf(request.equipmentSnapshot).displayName} ». Le code à lui donner à son arrivée est sur la demande.`,
        link: `/demandes/${request.id}`,
        data: { service_request_id: request.id },
        dedupeKey: `service_request.assigned:${request.id}:${offerId}`,
        email: true,
      });
    } catch (error) {
      this.logger.error(
        `Notification service_request.assigned non créée : ${(error as Error).message}`,
      );
    }
    if (onBehalf) {
      try {
        await this.notifications.notify(technician, {
          type: 'assignment.assigned_by_team',
          title: 'Une mission vous est attribuée',
          body: `Votre équipe vous a attribué la demande pour « ${equipmentOf(request.equipmentSnapshot).displayName} ».`,
          link: `/technicien/affectations`,
          data: { service_request_id: request.id },
          dedupeKey: `assignment.assigned_by_team:${request.id}:${offerId}`,
        });
      } catch (error) {
        this.logger.error(
          `Notification assignment.assigned_by_team non créée : ${(error as Error).message}`,
        );
      }
    }
    return this.get(offerId, userId);
  }

  async decline(offerId: string, userId: string): Promise<OfferDto> {
    await this.reach(offerId, userId);
    const { count } = await asDispatchSystem(
      async () =>
        await this.prisma.client.technicianOffer.updateMany({
          where: { id: offerId, status: 'PENDING' },
          data: { status: 'DECLINED', respondedAt: new Date() },
        }),
    );
    if (count !== 1) throw UNAVAILABLE();
    return this.get(offerId, userId);
  }

  // ------------------------------------------------------------------ interne

  /**
   * Proposition lue dans le contexte de l'utilisateur (RLS) : adressée à lui, ou à un technicien de l'équipe qu'il
   * gère (TEAM_MANAGE) ; 404 sinon.
   */
  private async reach(offerId: string, userId: string): Promise<ReachedOffer> {
    const row = await this.prisma.client.technicianOffer.findUnique({
      where: { id: offerId },
      include: { technicianProfile: { select: { userId: true } } },
    });
    if (!row) throw OUT_OF_SCOPE('technician_offer');
    const { technicianProfile, ...offer } = row;
    if (technicianProfile.userId === userId)
      return {
        offer,
        technicianUserId: technicianProfile.userId,
        onBehalf: false,
      };
    const access = await this.access.resolve(
      userId,
      offer.technicianOrganizationId,
    );
    if (!access?.permissions.has(TEAM_MANAGE))
      throw OUT_OF_SCOPE('technician_offer');
    return {
      offer,
      technicianUserId: technicianProfile.userId,
      onBehalf: true,
    };
  }

  /**
   * Demandes et vagues des propositions, lues dans le contexte de la diffusion : le technicien n'a pas accès aux
   * données de l'organisation cliente.
   */
  /**
   * Affectation née de chaque proposition acceptée (même demande, même technicien), la plus récente : lien de la
   * proposition vers la fiche de mission, en cours ou terminée.
   */
  private async assignmentsOf(
    offers: OfferRow[],
    userId: string,
  ): Promise<Map<string, string>> {
    const requestIds = offers
      .filter((offer) => offer.status === 'ACCEPTED')
      .map((offer) => offer.serviceRequestId);
    if (!requestIds.length) return new Map();
    const rows = await this.prisma.client.assignment.findMany({
      where: { technicianUserId: userId, serviceRequestId: { in: requestIds } },
      orderBy: [{ assignedAt: 'asc' }, { id: 'asc' }],
      select: { id: true, serviceRequestId: true },
    });
    return new Map(rows.map((row) => [row.serviceRequestId, row.id]));
  }

  private async contextOf(offers: OfferRow[]): Promise<{
    requests: Map<string, RequestRow>;
    rounds: Map<string, RoundRow>;
  }> {
    if (!offers.length) return { requests: new Map(), rounds: new Map() };
    const [requests, rounds] = await asDispatchSystem(
      async () =>
        await Promise.all([
          this.prisma.client.serviceRequest.findMany({
            where: {
              id: { in: [...new Set(offers.map((o) => o.serviceRequestId))] },
            },
            select: REQUEST_FIELDS,
          }),
          this.prisma.client.dispatchRound.findMany({
            where: {
              id: { in: [...new Set(offers.map((o) => o.dispatchRoundId))] },
            },
            select: { id: true, zone: true, priceIncreased: true },
          }),
        ]),
    );
    return {
      requests: new Map(requests.map((row) => [row.id, row])),
      rounds: new Map(rounds.map((row) => [row.id, row])),
    };
  }
}
