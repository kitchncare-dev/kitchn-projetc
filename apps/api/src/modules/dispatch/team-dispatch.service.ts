import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { asDispatchSystem } from '../../core/database/request-context.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import {
  NotificationsService,
  type NotificationInput,
} from '../notifications/notifications.service.js';
import { ServiceRequestsService } from '../requests/service-requests.service.js';
import { TechnicianCoverageService } from '../technicians/technician-coverage.service.js';
import { AssignmentsService } from './assignments.service.js';
import { scheduleConflict } from './dispatch-plan.js';
import { equipmentOf } from './dispatch.service.js';
import type {
  AssignmentDto,
  TeamAssignmentDto,
  TeamTechnicianRefDto,
} from './dto/assignment.dto.js';
import type { TeamOfferDto } from './dto/offer.dto.js';
import { OffersService } from './offers.service.js';

const conflict = (detail: string, code: string) =>
  new ApiException(HttpStatus.CONFLICT, detail, code);
const NOT_REASSIGNABLE = () =>
  conflict(
    'La mission ne peut plus changer de technicien : il est parti, arrivé ou la mission est terminée',
    'assignment_not_reassignable',
  );

/**
 * Pilotage de l'équipe (société de réparation, CHR ; R14) par celui qui la gère : demandes proposées à ses
 * techniciens, missions en cours, et réaffectation d'une mission à un collègue avant le départ du technicien.
 * Le propriétaire voit et attribue ; il n'agit pas à la place du technicien (départ, arrivée, devis).
 */
@Injectable()
export class TeamDispatchService {
  private readonly logger = new Logger(TeamDispatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly offers: OffersService,
    private readonly assignments: AssignmentsService,
    private readonly requests: ServiceRequestsService,
    private readonly coverage: TechnicianCoverageService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  teamOffers(organizationId: string): Promise<TeamOfferDto[]> {
    return this.offers.listTeam(organizationId);
  }

  /** Missions en cours des techniciens de l'équipe, avec les collègues vers qui les réaffecter. */
  async teamAssignments(
    organizationId: string,
    userId: string,
  ): Promise<TeamAssignmentDto[]> {
    const rows = await this.prisma.client.assignment.findMany({
      where: { technicianOrganizationId: organizationId, status: 'ACTIVE' },
      orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    if (!rows.length) return [];
    const [dtos, candidates] = await Promise.all([
      this.assignments.describe(rows, userId),
      this.candidates(rows),
    ]);
    const profiles = await this.technicians(
      rows.map((row) => row.technicianProfileId),
    );
    const byId = new Map(rows.map((row) => [row.id, row]));
    return dtos.map((dto) => {
      const row = byId.get(dto.id)!;
      const reassignable = !row.travelStartedAt && !row.arrivedAt;
      const extra: Pick<
        TeamAssignmentDto,
        'technician' | 'reassign_candidates'
      > = {
        technician: profiles.get(row.technicianProfileId) ?? {
          technician_profile_id: row.technicianProfileId,
          first_name: '',
          last_name: '',
          online: false,
        },
        reassign_candidates: reassignable ? (candidates.get(row.id) ?? []) : [],
      };
      return Object.assign(dto, extra);
    });
  }

  /**
   * Réaffecte une mission à un collègue (R14) : avant le départ et l'arrivée du technicien, vers un technicien de
   * l'équipe qui a reçu la demande sans la décliner, validé, en ligne et libre de toute intervention planifiée qui
   * la bloquerait. La mission garde sa conversation, son code d'arrivée et le prix du client.
   */
  async reassign(
    assignmentId: string,
    actorId: string,
    technicianProfileId: string,
  ): Promise<AssignmentDto> {
    const assignment = await this.assignments.find(assignmentId);
    if (
      assignment.status !== 'ACTIVE' ||
      assignment.travelStartedAt ||
      assignment.arrivedAt
    )
      throw NOT_REASSIGNABLE();
    if (assignment.technicianProfileId === technicianProfileId)
      throw conflict('Ce technicien a déjà cette mission', 'same_technician');
    const target = await this.prisma.client.technicianProfile.findFirst({
      where: {
        id: technicianProfileId,
        organizationId: assignment.technicianOrganizationId,
        leftTeamAt: null,
      },
      select: {
        id: true,
        userId: true,
        verificationStatus: true,
        user: {
          select: { id: true, email: true, firstName: true, lastName: true },
        },
      },
    });
    if (!target)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Ce technicien ne fait pas partie de l’équipe',
        'team_technician_not_found',
      );
    if (target.verificationStatus !== 'ACCEPTED')
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'Ce technicien ne peut pas recevoir de mission (dossier non validé)',
        'technician_not_verified',
      );
    const offer = await this.prisma.client.technicianOffer.findFirst({
      where: {
        serviceRequestId: assignment.serviceRequestId,
        technicianProfileId: target.id,
        status: { in: ['PENDING', 'TAKEN'] },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    if (!offer)
      throw conflict(
        'Ce technicien n’a pas reçu cette demande (compétences, zone ou horaires) ou l’a déclinée',
        'technician_not_offered',
      );
    const presence = await this.coverage.presence([target.id]);
    if (!presence.get(target.id)?.online)
      throw conflict(
        'Ce technicien est hors ligne : il doit être en ligne pour reprendre la mission',
        'technician_offline',
      );
    const [request] = await this.requests.findAssigned([
      assignment.serviceRequestId,
    ]);
    if (
      request &&
      scheduleConflict(
        request,
        await this.offers.plannedStarts(target.id),
        new Date(),
      )
    )
      throw conflict(
        'Ce technicien a une intervention planifiée qui empêche de lui confier cette mission',
        'technician_schedule_conflict',
      );

    const previousUserId = assignment.technicianUserId;
    const now = new Date();
    await asDispatchSystem(
      async () =>
        await this.prisma.client.$transaction(async (tx) => {
          // Conditions reprises dans la mise à jour : un départ simultané l'emporte
          const { count } = await tx.assignment.updateMany({
            where: {
              id: assignment.id,
              status: 'ACTIVE',
              technicianProfileId: assignment.technicianProfileId,
              travelStartedAt: null,
              arrivedAt: null,
              onSiteSince: null,
              diagnosticReport: null,
              quote: null,
              // Une position déjà envoyée appartient à l'ancien technicien : elle fausserait l'arrivée du nouveau
              positions: { none: {} },
            },
            data: {
              technicianProfileId: target.id,
              technicianUserId: target.userId,
              offerId: offer.id,
              // Suivi du retard (R24) : il ne démarre qu'au départ, remis à zéro par prudence
              expectedArrivalAt: null,
              lateSince: null,
              lateCheckAt: null,
              lateCheckDistanceM: null,
            },
          });
          if (count !== 1) throw NOT_REASSIGNABLE();
          // L'ancienne proposition ne révèle plus l'adresse ni le contact à l'ancien technicien
          await tx.technicianOffer.update({
            where: { id: assignment.offerId },
            data: { status: 'TAKEN', respondedAt: null },
          });
          await tx.technicianOffer.update({
            where: { id: offer.id },
            data: { status: 'ACCEPTED', respondedAt: now },
          });
          await this.audit.record(
            {
              action: AuditAction.AssignmentReassigned,
              resourceType: AuditResource.Assignment,
              resourceId: assignment.id,
              organizationId: assignment.organizationId,
              actorUserId: actorId,
              before: {
                technician_profile_id: assignment.technicianProfileId,
                offer_id: assignment.offerId,
              },
              after: { technician_profile_id: target.id, offer_id: offer.id },
            },
            tx,
          );
        }),
    );

    const what = request
      ? `« ${equipmentOf(request.equipmentSnapshot).displayName} »`
      : 'votre demande';
    if (request)
      await this.notify(request.createdById, {
        type: 'service_request.technician_changed',
        title: 'Un autre technicien se charge de votre demande',
        body: `${target.user.firstName} ${target.user.lastName.slice(0, 1)}., de la même équipe, intervient désormais pour ${what}. Le code d’arrivée ne change pas.`,
        link: `/demandes/${request.id}`,
        data: { service_request_id: request.id },
        dedupeKey: `service_request.technician_changed:${assignment.id}:${offer.id}:${now.toISOString()}`,
        email: true,
      });
    await this.notify(previousUserId, {
      type: 'assignment.reassigned_away',
      title: 'Mission confiée à un collègue',
      body: `Votre équipe a confié à un collègue la mission pour ${what}.`,
      link: '/technicien/affectations',
      data: { assignment_id: assignment.id },
      dedupeKey: `assignment.reassigned_away:${assignment.id}:${offer.id}:${now.toISOString()}`,
    });
    await this.notify(target.userId, {
      type: 'assignment.assigned_by_team',
      title: 'Une mission vous est attribuée',
      body: `Votre équipe vous a confié la mission pour ${what}.`,
      link: `/technicien/affectations/${assignment.id}`,
      data: { assignment_id: assignment.id },
      dedupeKey: `assignment.assigned_by_team:${assignment.id}:${offer.id}:${now.toISOString()}`,
    });
    return this.assignments.get(assignment.id, actorId);
  }

  // ------------------------------------------------------------------ interne

  /** Collègues qui ont reçu la demande sans la décliner (ni retirés de l'équipe), par mission. */
  private async candidates(
    rows: {
      id: string;
      serviceRequestId: string;
      technicianProfileId: string;
    }[],
  ): Promise<Map<string, TeamTechnicianRefDto[]>> {
    const offers = await this.prisma.client.technicianOffer.findMany({
      where: {
        serviceRequestId: { in: rows.map((row) => row.serviceRequestId) },
        status: { in: ['PENDING', 'TAKEN'] },
        technicianProfile: {
          leftTeamAt: null,
          verificationStatus: 'ACCEPTED',
        },
      },
      select: { serviceRequestId: true, technicianProfileId: true },
    });
    const profiles = await this.technicians(
      offers.map((offer) => offer.technicianProfileId),
    );
    const result = new Map<string, TeamTechnicianRefDto[]>();
    for (const row of rows) {
      const seen = new Set<string>();
      const list: TeamTechnicianRefDto[] = [];
      for (const offer of offers) {
        if (
          offer.serviceRequestId !== row.serviceRequestId ||
          offer.technicianProfileId === row.technicianProfileId ||
          seen.has(offer.technicianProfileId)
        )
          continue;
        seen.add(offer.technicianProfileId);
        const profile = profiles.get(offer.technicianProfileId);
        if (profile) list.push(profile);
      }
      result.set(row.id, list);
    }
    return result;
  }

  private async technicians(
    ids: string[],
  ): Promise<Map<string, TeamTechnicianRefDto>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Map();
    const [rows, presence] = await Promise.all([
      this.prisma.client.technicianProfile.findMany({
        where: { id: { in: unique } },
        select: {
          id: true,
          user: { select: { firstName: true, lastName: true } },
        },
      }),
      this.coverage.presence(unique),
    ]);
    return new Map(
      rows.map((row) => [
        row.id,
        {
          technician_profile_id: row.id,
          first_name: row.user.firstName,
          last_name: row.user.lastName,
          online: presence.get(row.id)?.online ?? false,
        },
      ]),
    );
  }

  /** Notification après l'opération : un échec ne l'annule pas. */
  private async notify(
    userId: string,
    input: NotificationInput,
  ): Promise<void> {
    try {
      const user = await this.prisma.client.user.findUniqueOrThrow({
        where: { id: userId },
        select: { id: true, email: true, firstName: true },
      });
      await this.notifications.notify(user, input);
    } catch (error) {
      this.logger.error(
        `Notification ${input.type} non créée : ${(error as Error).message}`,
      );
    }
  }
}
