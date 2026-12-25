import {
  HttpStatus,
  Injectable,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import { asDispatchSystem } from '../../core/database/request-context.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ChangePublisher } from '../../core/events/change-publisher.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type {
  Assignment,
  Prisma,
  DispatchSetting,
  StartCheckMethod,
} from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import {
  NotificationsService,
  type NotificationInput,
} from '../notifications/notifications.service.js';
import { OUT_OF_SCOPE } from '../organizations/organization-access.service.js';
import type { RequestDownloadLinkDto } from '../requests/dto/service-request.dto.js';
import { toAttachmentDto } from '../requests/service-request.mapper.js';
import {
  ServiceRequestsService,
  type AssignedRequestRow,
} from '../requests/service-requests.service.js';
import { arrivalState, distanceMeters, nextArrivalStep } from './arrival.js';
import {
  expectedArrival,
  FRESH_POSITION_MS,
  nextLateStep,
} from './late-arrival.js';
import { DispatchSettingsService } from './dispatch-settings.service.js';
import { DispatchService, equipmentOf, placeOf } from './dispatch.service.js';
import type { MissionHistoryItemDto } from './dto/mission-history.dto.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import type {
  AssignmentDto,
  AssignmentListDto,
  PositionDto,
} from './dto/assignment.dto.js';
import { StartCodesService } from './start-codes.service.js';

export const ASSIGNMENT_UPDATE = 'assignment.update';

const conflict = (detail: string, code: string) =>
  new ApiException(HttpStatus.CONFLICT, detail, code);

const NOT_ASSIGNED_TECHNICIAN = () =>
  new ApiException(
    HttpStatus.FORBIDDEN,
    'Seul le technicien affecté peut faire cette action',
    'not_assigned_technician',
  );

/** Affectation en cours, demande pas encore commencée sur place. */
const ON_THE_WAY_STATUSES = ['ASSIGNED'];

/**
 * Affectations vues par le technicien (F14, suite) : demande complète (adresse, contact, pièces jointes), départ,
 * positions et arrivée sur place (R05 : présence de `arrival_minutes` à `arrival_radius_m` au plus). Les écritures
 * (affectation, positions, statut de la demande) se font dans le contexte « dispatch » (ADR 0011) ; la demande
 * est lue sous l'identité du technicien (RLS : affectation active de son organisation).
 */
/**
 * Démarrage planifié sans code : la dernière position doit dater de moins de 2 minutes (deux envois de la page de
 * la mission, une position par minute) et être dans le rayon.
 */
export const START_PRESENCE_FRESH_MS = 2 * 60_000;

const HISTORY_SELECT = {
  id: true,
  serviceRequestId: true,
  assignedAt: true,
  endedAt: true,
  technicianFeeCents: true,
  intervention: { select: { id: true } },
} satisfies Prisma.AssignmentSelect;

type HistoryRow = Prisma.AssignmentGetPayload<{
  select: typeof HISTORY_SELECT;
}>;

@Injectable()
export class AssignmentsService implements OnModuleInit {
  private readonly logger = new Logger(AssignmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly requests: ServiceRequestsService,
    private readonly settings: DispatchSettingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly startCodes: StartCodesService,
    private readonly dispatch: DispatchService,
    private readonly changes: ChangePublisher,
  ) {}

  onModuleInit(): void {
    // Annulation par le restaurateur (R24 : sans frais si le technicien est en retard) : fin de l'affectation
    this.requests.onCancelled(async (id) => {
      await this.endForCancelledRequest(id);
    });
  }

  /**
   * Efface les positions des affectations terminées depuis plus de 48 h (R05 g : donnée personnelle, gardée le
   * temps d'ouvrir un litige). Fonction SECURITY DEFINER : app_runtime n'a pas DELETE. Renvoie le nombre effacé.
   */
  async purgeEndedPositions(): Promise<number> {
    const [row] = await this.prisma.client.$queryRaw<{ purged: number }[]>`
      SELECT app.purge_assignment_positions() AS purged`;
    const purged = row?.purged ?? 0;
    if (purged > 0)
      this.logger.log(`${purged} position(s) effacée(s) (R05 g, 48 h).`);
    return purged;
  }

  /** Affectations actives du technicien connecté, les plus récentes d'abord. */
  async listMine(userId: string): Promise<AssignmentListDto> {
    const assignments = await this.prisma.client.assignment.findMany({
      where: { technicianUserId: userId, status: 'ACTIVE' },
      orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
    const items = await this.toDtos(assignments, userId);
    return { items, total: items.length };
  }

  /** Missions terminées du technicien connecté (F16), les plus récentes d'abord. */
  async history(
    userId: string,
    page: Page,
  ): Promise<Paginated<MissionHistoryItemDto>> {
    const where = { technicianUserId: userId, status: 'COMPLETED' } as const;
    const [rows, total] = await Promise.all([
      this.prisma.client.assignment.findMany({
        where,
        orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
        select: HISTORY_SELECT,
        ...page,
      }),
      this.prisma.client.assignment.count({ where }),
    ]);
    return { items: await this.toHistoryDtos(rows), total };
  }

  /** Une mission terminée du technicien connecté ; 404 si elle n'est pas à lui ou pas terminée. */
  async historyItem(
    id: string,
    userId: string,
  ): Promise<MissionHistoryItemDto> {
    const row = await this.prisma.client.assignment.findFirst({
      where: { id, technicianUserId: userId, status: 'COMPLETED' },
      select: HISTORY_SELECT,
    });
    const [dto] = row ? await this.toHistoryDtos([row]) : [];
    if (!dto) throw OUT_OF_SCOPE('assignment');
    return dto;
  }

  private async toHistoryDtos(
    rows: HistoryRow[],
  ): Promise<MissionHistoryItemDto[]> {
    if (!rows.length) return [];
    // Demande terminée : plus lisible sous RLS, seul son résumé l'est (fonction de la migration technician_history)
    const summaries = await this.prisma.client.$queryRaw<
      {
        service_request_id: string;
        description: string;
        equipment_snapshot: unknown;
        place: Record<string, string | null>;
      }[]
    >`SELECT * FROM app.technician_completed_requests()`;
    const byId = new Map(summaries.map((s) => [s.service_request_id, s]));
    return rows.flatMap((row) => {
      const summary = byId.get(row.serviceRequestId);
      if (!summary) return [];
      const place = summary.place;
      return [
        {
          id: row.id,
          service_request_id: row.serviceRequestId,
          assigned_at: row.assignedAt.toISOString(),
          completed_at: (row.endedAt ?? row.assignedAt).toISOString(),
          technician_fee_cents: row.technicianFeeCents,
          outcome: row.intervention ? 'INTERVENTION' : 'REPORT_ONLY',
          equipment_name: equipmentOf(summary.equipment_snapshot).displayName,
          description: summary.description,
          place: {
            name: place.name ?? null,
            kind: place.kind ?? null,
            address_line1: place.address_line1 ?? null,
            address_line2: place.address_line2 ?? null,
            postal_code: place.postal_code ?? '',
            city: place.city ?? '',
          },
        },
      ];
    });
  }

  async get(id: string, userId: string): Promise<AssignmentDto> {
    const [dto] = await this.toDtos([await this.find(id)], userId);
    if (!dto) throw OUT_OF_SCOPE('assignment');
    return dto;
  }

  /** Affectation lue sous RLS (organisation cliente ou organisation du technicien) ; 404 sinon. */
  async find(id: string): Promise<Assignment> {
    const assignment = await this.prisma.client.assignment.findUnique({
      where: { id },
    });
    if (!assignment) throw OUT_OF_SCOPE('assignment');
    return assignment;
  }

  /**
   * Affectation dont la conversation est ouverte (F22) : active, ou clôturée (la messagerie reste ouverte après
   * la clôture) ; null après un désistement ou sans technicien. Sous RLS.
   */
  async openConversationForRequest(
    serviceRequestId: string,
  ): Promise<Assignment | null> {
    return this.prisma.client.assignment.findFirst({
      where: { serviceRequestId, status: { in: ['ACTIVE', 'COMPLETED'] } },
      orderBy: { assignedAt: 'desc' },
    });
  }

  /** Affectation clôturée d'une demande (sous RLS), ou null. */
  async completedForRequest(
    serviceRequestId: string,
  ): Promise<Assignment | null> {
    return this.prisma.client.assignment.findFirst({
      where: { serviceRequestId, status: 'COMPLETED' },
    });
  }

  /** Affectations clôturées de plusieurs demandes (fin de l'intervention), pour les avis à donner. */
  async completedForRequests(
    serviceRequestIds: string[],
  ): Promise<
    { serviceRequestId: string; endedAt: Date | null; updatedAt: Date }[]
  > {
    if (serviceRequestIds.length === 0) return [];
    return this.prisma.client.assignment.findMany({
      where: {
        serviceRequestId: { in: serviceRequestIds },
        status: 'COMPLETED',
      },
      select: { serviceRequestId: true, endedAt: true, updatedAt: true },
    });
  }

  /**
   * Créateur de la demande d'une affectation clôturée de l'organisation du technicien connecté (la demande ne
   * lui est plus lisible sous RLS) : destinataire des notifications de message après la clôture.
   */
  async completedRequestCreator(assignmentId: string): Promise<string | null> {
    const [row] = await this.prisma.client.$queryRaw<
      { creator: string | null }[]
    >`SELECT app.completed_assignment_request_creator(${assignmentId}::uuid) AS creator`;
    return row?.creator ?? null;
  }

  /** Affectation active d'une demande (organisation cliente ou du technicien, sous RLS), ou null. */
  async activeForRequest(serviceRequestId: string): Promise<Assignment | null> {
    return this.prisma.client.assignment.findFirst({
      where: { serviceRequestId, status: 'ACTIVE' },
    });
  }

  /**
   * Affectation active dont l'utilisateur est le technicien, arrivée acquise : préalable au rapport et au devis
   * (F15). Renvoie aussi la demande, lue sous l'identité du technicien.
   */
  async requireArrived(
    id: string,
    userId: string,
  ): Promise<{ assignment: Assignment; request: AssignedRequestRow }> {
    const assignment = await this.find(id);
    if (assignment.technicianUserId !== userId) throw NOT_ASSIGNED_TECHNICIAN();
    if (assignment.status !== 'ACTIVE')
      throw conflict('Cette affectation est terminée', 'assignment_ended');
    if (!assignment.arrivalConfirmedAt)
      throw conflict(
        'L’arrivée sur place doit d’abord être validée (10 minutes sur place ou code du restaurateur)',
        'arrival_not_confirmed',
      );
    const [request] = await this.requests.findAssigned([
      assignment.serviceRequestId,
    ]);
    if (!request) throw OUT_OF_SCOPE('assignment');
    return { assignment, request };
  }

  /**
   * Fin de l'affectation à la clôture de la demande (F16), dans la transaction de l'appelant (contexte système
   * « interventions »). Le technicien perd ensuite la lecture de la demande (app.assigned_service_request_ids).
   */
  async markCompleted(tx: Tx, id: string, now: Date): Promise<boolean> {
    const { count } = await tx.assignment.updateMany({
      where: { id, status: 'ACTIVE' },
      data: { status: 'COMPLETED', endedAt: now },
    });
    return count === 1;
  }

  /**
   * Devis refusé ou expiré (R22) : la demande est clôturée pour de bon (`COMPLETED`, auteur = restaurateur, vide
   * pour une expiration) et l'affectation terminée ; le technicien n'est plus affecté. Renvoie faux si la demande
   * n'était plus en cours.
   */
  async closeAfterRefusal(
    tx: Tx,
    assignment: {
      id: string;
      serviceRequestId: string;
      organizationId: string;
    },
    userId: string | null,
    now: Date,
  ): Promise<boolean> {
    return (
      (await this.requests.markCompleted(
        tx,
        {
          id: assignment.serviceRequestId,
          organizationId: assignment.organizationId,
        },
        userId,
      )) && (await this.markCompleted(tx, assignment.id, now))
    );
  }

  /** Lien temporaire vers une pièce jointe de la demande affectée. */
  async attachmentLink(
    id: string,
    attachmentId: string,
    variant?: 'poster',
  ): Promise<RequestDownloadLinkDto> {
    const assignment = await this.find(id);
    if (assignment.status !== 'ACTIVE') throw OUT_OF_SCOPE('assignment');
    return this.requests.attachmentLink(
      assignment.serviceRequestId,
      attachmentId,
      { side: 'technician', variant },
    );
  }

  /** Photo d'accès figée dans la demande (technicien affecté, affectation active). */
  async accessPhotoLink(id: string): Promise<RequestDownloadLinkDto> {
    const assignment = await this.find(id);
    if (assignment.status !== 'ACTIVE') throw OUT_OF_SCOPE('assignment');
    return this.requests.accessPhotoLink(assignment.serviceRequestId);
  }

  /** Le technicien part vers l'établissement : le restaurateur est prévenu. */
  /**
   * Départ vers l'établissement. R24 : l'arrivée est prévue à départ + trajet estimé (depuis la position actuelle
   * si elle est partagée, sinon la dernière position récente, sinon l'adresse de départ du profil) + marge.
   */
  async startTravel(
    id: string,
    userId: string,
    position?: PositionDto,
    now = new Date(),
  ): Promise<AssignmentDto> {
    const assignment = await this.ownActive(id, userId);
    const request = await this.requestFor(assignment);
    if (!ON_THE_WAY_STATUSES.includes(request.status))
      throw conflict(
        'Le technicien est déjà arrivé sur place',
        'already_arrived',
      );
    const rule = await this.settings.current();
    const distanceM = await this.originDistance(
      assignment,
      request,
      position,
      now,
      true,
    );
    const expected = expectedArrival(now, distanceM, rule);
    const { count } = await asDispatchSystem(
      async () =>
        await this.prisma.client.assignment.updateMany({
          where: { id, status: 'ACTIVE', travelStartedAt: null },
          data: { travelStartedAt: now, expectedArrivalAt: expected },
        }),
    );
    if (count !== 1)
      throw conflict('Le départ est déjà indiqué', 'travel_already_started');
    const technician = await this.technicianName(userId);
    await this.notifyClient(request, {
      type: 'service_request.technician_on_the_way',
      title: 'Le technicien est en route',
      body: `${technician} est en route vers votre établissement pour « ${equipmentOf(request.equipmentSnapshot).displayName} ». Arrivée prévue vers ${clock(expected)}.`,
      link: `/demandes/${request.id}`,
      data: { service_request_id: request.id, assignment_id: id },
      dedupeKey: `service_request.technician_on_the_way:${id}`,
    });
    return this.get(id, userId);
  }

  /**
   * Position du technicien (R05). Une position hors du rayon interrompt la présence ; l'arrivée est acquise par
   * une position dans le rayon reçue au moins `arrival_minutes` après le début de la présence. Alors la demande
   * passe « en cours » (IN_PROGRESS), le déplacement est dû (R01) et le restaurateur est prévenu.
   */
  async recordPosition(
    id: string,
    userId: string,
    input: PositionDto,
    now = new Date(),
  ): Promise<AssignmentDto> {
    const assignment = await this.ownActive(id, userId);
    const request = await this.requestFor(assignment);
    if (assignment.arrivalConfirmedAt) {
      // Intervention planifiée (F16) : la présence sur place remplace le code pour démarrer
      if (!(await this.awaitingScheduledStart([id])).has(id))
        throw conflict(
          'L’arrivée sur place est déjà validée',
          'already_arrived',
        );
      return this.recordStartPresence(assignment, request, userId, input, now);
    }
    if (!ON_THE_WAY_STATUSES.includes(request.status))
      throw conflict('L’arrivée sur place est déjà validée', 'already_arrived');
    const target = placeOf(request.establishmentSnapshot).location;
    if (!target)
      throw conflict(
        'L’adresse de l’établissement n’a pas pu être localisée : saisissez le code donné par le restaurateur',
        'establishment_not_located',
      );
    const rule = await this.settings.current();
    const distanceM = distanceMeters(input, target);
    const radius = {
      radiusM: rule.arrivalRadiusM,
      minutes: rule.arrivalMinutes,
    };

    const confirmed = await asDispatchSystem(
      async () =>
        await this.prisma.client.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM app.assignments WHERE id = ${id}::uuid FOR UPDATE`;
          const current = await tx.assignment.findUniqueOrThrow({
            where: { id },
          });
          if (current.status !== 'ACTIVE' || current.arrivalConfirmedAt)
            throw conflict(
              'L’arrivée sur place est déjà validée',
              'already_arrived',
            );
          const step = nextArrivalStep(
            current.onSiteSince,
            distanceM,
            radius,
            now,
          );
          await tx.assignmentPosition.create({
            data: {
              organizationId: current.organizationId,
              assignmentId: id,
              technicianOrganizationId: current.technicianOrganizationId,
              latitude: input.latitude,
              longitude: input.longitude,
              accuracyM: input.accuracy_m ?? null,
              distanceM,
              withinRadius: step.onSiteSince !== null,
              createdAt: now,
            },
          });
          if (!step.confirmed) {
            await tx.assignment.update({
              where: { id },
              data: { onSiteSince: step.onSiteSince },
            });
            return false;
          }
          await this.confirmArrival(tx, current, request, userId, {
            method: 'PRESENCE',
            arrivedAt: step.onSiteSince ?? now,
            now,
            distanceM,
            accuracyM: input.accuracy_m ?? null,
            audit: { radius_m: radius.radiusM, minutes: radius.minutes },
          });
          return true;
        }),
    );

    if (confirmed) {
      // La route des positions n'annonce rien d'elle-même (une position toutes les quelques secondes)
      await this.changes.requestChanged(request.id);
      await this.notifyArrival(request, id, userId);
    }
    return this.get(id, userId);
  }

  /**
   * Arrivée validée par le code du restaurateur, sans attendre les 10 minutes de présence (ni la géolocalisation,
   * utile quand l'adresse n'a pas pu être localisée). Mêmes effets que l'arrivée par la présence.
   */
  async arriveWithCode(
    id: string,
    userId: string,
    code: string,
    now = new Date(),
  ): Promise<AssignmentDto> {
    const assignment = await this.ownActive(id, userId);
    const request = await this.requestFor(assignment);
    if (
      assignment.arrivalConfirmedAt ||
      !ON_THE_WAY_STATUSES.includes(request.status)
    )
      throw conflict('L’arrivée sur place est déjà validée', 'already_arrived');
    await this.startCodes.verify(id, code);
    await asDispatchSystem(
      async () =>
        await this.prisma.client.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM app.assignments WHERE id = ${id}::uuid FOR UPDATE`;
          const current = await tx.assignment.findUniqueOrThrow({
            where: { id },
          });
          if (current.status !== 'ACTIVE' || current.arrivalConfirmedAt)
            throw conflict(
              'L’arrivée sur place est déjà validée',
              'already_arrived',
            );
          await this.confirmArrival(tx, current, request, userId, {
            method: 'CODE',
            arrivedAt: now,
            now,
            distanceM: null,
            accuracyM: null,
            audit: {},
          });
        }),
    );
    await this.notifyArrival(request, id, userId);
    return this.get(id, userId);
  }

  /**
   * Affectations (parmi ids) dont le devis est planifié et l'intervention pas encore démarrée : la présence de
   * 10 minutes sur place ou le code du restaurateur permet alors de démarrer (F16).
   */
  async awaitingScheduledStart(ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await this.prisma.client.assignment.findMany({
      where: {
        id: { in: ids },
        status: 'ACTIVE',
        arrivalConfirmedAt: { not: null },
        quote: { is: { status: 'SCHEDULED' } },
        intervention: { is: null },
      },
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  }

  /** Démarrage d'une intervention planifiée : présence suffisante sur place, ou code du restaurateur. */
  async verifyScheduledStart(
    assignment: Assignment,
    code: string | undefined,
    now = new Date(),
  ): Promise<StartCheckMethod> {
    if (code) {
      await this.startCodes.verify(assignment.id, code);
      return 'CODE';
    }
    // Présence acquise ET toujours sur place : la dernière position est récente et dans le rayon
    if (assignment.startPresenceConfirmedAt) {
      // Positions lisibles dans le seul contexte système de la diffusion (RLS)
      const last = await asDispatchSystem(
        async () =>
          await this.prisma.client.assignmentPosition.findFirst({
            where: { assignmentId: assignment.id, createdAt: { lte: now } },
            orderBy: { createdAt: 'desc' },
            select: { createdAt: true, withinRadius: true },
          }),
      );
      if (
        last?.withinRadius &&
        last.createdAt.getTime() >= now.getTime() - START_PRESENCE_FRESH_MS
      )
        return 'PRESENCE';
    }
    throw new ApiException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'Intervention planifiée : saisissez le code donné par le restaurateur, ou restez sur place, page de la mission ouverte, le temps demandé',
      'start_code_required',
    );
  }

  // ------------------------------------------------------------------ interne

  /** Arrivée acquise (présence ou code) : demande « en cours », déplacement dû (R01), journal d'audit. */
  private async confirmArrival(
    tx: Tx,
    current: Assignment,
    request: AssignedRequestRow,
    userId: string,
    arrival: {
      method: 'PRESENCE' | 'CODE';
      arrivedAt: Date;
      now: Date;
      distanceM: number | null;
      accuracyM: number | null;
      audit: Record<string, number>;
    },
  ): Promise<void> {
    await tx.assignment.update({
      where: { id: current.id },
      data: {
        ...(arrival.method === 'PRESENCE'
          ? { onSiteSince: arrival.arrivedAt }
          : {}),
        arrivedAt: arrival.arrivedAt,
        arrivalConfirmedAt: arrival.now,
        arrivalDistanceM: arrival.distanceM,
        arrivalAccuracyM: arrival.accuracyM,
        arrivalMethod: arrival.method,
      },
    });
    if (!(await this.requests.markInProgress(tx, request, userId)))
      throw conflict(
        'La demande n’est plus en attente du technicien',
        'request_not_assigned',
      );
    await this.audit.record(
      {
        action: AuditAction.AssignmentArrived,
        resourceType: AuditResource.Assignment,
        resourceId: current.id,
        organizationId: current.organizationId,
        actorUserId: userId,
        after: {
          service_request_id: current.serviceRequestId,
          method: arrival.method,
          arrived_at: arrival.arrivedAt.toISOString(),
          confirmed_at: arrival.now.toISOString(),
          distance_m: arrival.distanceM,
          accuracy_m: arrival.accuracyM,
          ...arrival.audit,
        },
      },
      tx,
    );
  }

  private async notifyArrival(
    request: AssignedRequestRow,
    id: string,
    userId: string,
  ): Promise<void> {
    const technician = await this.technicianName(userId);
    await this.notifyClient(request, {
      type: 'service_request.technician_arrived',
      title: 'Le technicien est arrivé',
      body: `${technician} est arrivé dans votre établissement pour « ${equipmentOf(request.equipmentSnapshot).displayName} ». Il va vous transmettre son diagnostic.`,
      link: `/demandes/${request.id}`,
      data: { service_request_id: request.id, assignment_id: id },
      dedupeKey: `service_request.technician_arrived:${id}`,
    });
  }

  /**
   * Position reçue avant le démarrage d'une intervention planifiée : même règle que l'arrivée (rayon et durée de
   * présence), comptée à part ; la présence acquise permet de démarrer sans code tant que le technicien reste sur
   * place (positions récentes dans le rayon) ; une position hors du rayon la remet à zéro.
   */
  private async recordStartPresence(
    assignment: Assignment,
    request: AssignedRequestRow,
    userId: string,
    input: PositionDto,
    now: Date,
  ): Promise<AssignmentDto> {
    const id = assignment.id;
    const target = placeOf(request.establishmentSnapshot).location;
    if (!target)
      throw conflict(
        'L’adresse de l’établissement n’a pas pu être localisée : saisissez le code donné par le restaurateur',
        'establishment_not_located',
      );
    const rule = await this.settings.current();
    const distanceM = distanceMeters(input, target);
    await asDispatchSystem(
      async () =>
        await this.prisma.client.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM app.assignments WHERE id = ${id}::uuid FOR UPDATE`;
          const current = await tx.assignment.findUniqueOrThrow({
            where: { id },
          });
          if (current.status !== 'ACTIVE') return;
          const step = nextArrivalStep(
            current.startOnSiteSince,
            distanceM,
            { radiusM: rule.arrivalRadiusM, minutes: rule.arrivalMinutes },
            now,
          );
          await tx.assignmentPosition.create({
            data: {
              organizationId: current.organizationId,
              assignmentId: id,
              technicianOrganizationId: current.technicianOrganizationId,
              latitude: input.latitude,
              longitude: input.longitude,
              accuracyM: input.accuracy_m ?? null,
              distanceM,
              withinRadius: step.onSiteSince !== null,
              createdAt: now,
            },
          });
          await tx.assignment.update({
            where: { id },
            data: {
              startOnSiteSince: step.onSiteSince,
              // Une position hors du rayon remet la présence à zéro, même acquise
              startPresenceConfirmedAt: step.confirmed
                ? (current.startPresenceConfirmedAt ?? now)
                : null,
            },
          });
        }),
    );
    return this.get(id, userId);
  }

  // ------------------------------------------------------------------ retard et désistement (R24)

  /**
   * Réponse à « Êtes-vous toujours en route ? » : nouvelle arrivée prévue depuis la position actuelle (ou la
   * dernière connue), contrôle remis à zéro ; le restaurateur est prévenu.
   */
  async confirmOnTheWay(
    id: string,
    userId: string,
    position?: PositionDto,
    now = new Date(),
  ): Promise<AssignmentDto> {
    const assignment = await this.ownActive(id, userId);
    const request = await this.requestFor(assignment);
    if (!assignment.lateCheckAt || assignment.arrivalConfirmedAt)
      throw conflict(
        'Aucune confirmation n’est attendue pour cette mission',
        'no_late_check',
      );
    const rule = await this.settings.current();
    const distanceM =
      (await this.originDistance(assignment, request, position, now, false)) ??
      assignment.lateCheckDistanceM;
    const expected = expectedArrival(now, distanceM, rule);
    const { count } = await asDispatchSystem(
      async () =>
        await this.prisma.client.assignment.updateMany({
          where: {
            id,
            status: 'ACTIVE',
            arrivalConfirmedAt: null,
            lateCheckAt: { not: null },
          },
          data: {
            expectedArrivalAt: expected,
            lateCheckAt: null,
            lateCheckDistanceM: null,
          },
        }),
    );
    if (count !== 1)
      throw conflict('Cette affectation est terminée', 'assignment_ended');
    await this.notifyClient(request, {
      type: 'service_request.technician_late',
      title: 'Le technicien est toujours en route',
      body: `${await this.technicianName(userId)} confirme être en route. Nouvelle arrivée prévue vers ${clock(expected)}. Vous pouvez toujours annuler sans frais.`,
      link: `/demandes/${request.id}`,
      data: { service_request_id: request.id, assignment_id: id },
      dedupeKey: `service_request.technician_late:${id}:${expected.toISOString()}`,
    });
    return this.get(id, userId);
  }

  /** Le technicien se désiste avant d'arriver (R24) : la demande est relancée aussitôt sur toutes les zones. */
  async withdraw(id: string, userId: string): Promise<void> {
    const assignment = await this.ownActive(id, userId);
    if (assignment.arrivalConfirmedAt)
      throw conflict(
        'L’arrivée sur place est déjà validée : la mission ne peut plus être abandonnée',
        'already_arrived',
      );
    if (!(await this.endAndRelaunch(assignment, 'WITHDRAWN', userId)))
      throw conflict('Cette affectation est terminée', 'assignment_ended');
  }

  /**
   * Passage périodique (chaque minute, R24) : affectations en route dont l'arrivée prévue est dépassée. Le
   * technicien qui se rapproche voit son arrivée recalculée ; sinon on lui demande s'il est toujours en route, et
   * sans réponse ni progression dans le délai, il est considéré comme désisté. Répare aussi une affectation
   * restée active après l'annulation de sa demande. Renvoie le nombre d'affectations traitées.
   */
  async watchArrivals(now = new Date()): Promise<number> {
    const rule = await this.settings.current();
    const [due, orphans] = await asDispatchSystem(
      async () =>
        await Promise.all([
          this.prisma.client.assignment.findMany({
            where: {
              status: 'ACTIVE',
              arrivalConfirmedAt: null,
              onSiteSince: null,
              expectedArrivalAt: { lte: now },
              serviceRequest: { status: 'ASSIGNED' },
            },
            orderBy: { expectedArrivalAt: 'asc' },
            take: 200,
          }),
          this.prisma.client.assignment.findMany({
            where: {
              status: 'ACTIVE',
              serviceRequest: { status: 'CANCELLED' },
            },
            select: { serviceRequestId: true },
            take: 200,
          }),
        ]),
    );
    let count = 0;
    for (const { serviceRequestId } of orphans)
      if (await this.endForCancelledRequest(serviceRequestId)) {
        count += 1;
        await this.changes.requestChanged(serviceRequestId);
      }
    for (const assignment of due) {
      try {
        if (await this.checkLate(assignment, rule, now)) {
          count += 1;
          await this.changes.requestChanged(assignment.serviceRequestId);
        }
      } catch (error) {
        this.logger.error(
          `Contrôle du retard de ${assignment.id} en échec : ${(error as Error).message}`,
        );
      }
    }
    return count;
  }

  /** Demande annulée par le restaurateur (R24) : l'affectation active prend fin, le technicien est prévenu. */
  async endForCancelledRequest(serviceRequestId: string): Promise<number> {
    const now = new Date();
    const ended = await asDispatchSystem(
      async () =>
        await this.prisma.client.$transaction(async (tx) => {
          const active = await tx.assignment.findFirst({
            where: {
              serviceRequestId,
              status: 'ACTIVE',
              serviceRequest: { status: 'CANCELLED' },
            },
          });
          if (!active) return null;
          const { count } = await tx.assignment.updateMany({
            where: { id: active.id, status: 'ACTIVE' },
            data: {
              status: 'ENDED',
              endedAt: now,
              endReason: 'CUSTOMER_CANCELLED',
            },
          });
          if (count !== 1) return null;
          await this.recordEnd(tx, active, 'CUSTOMER_CANCELLED', null);
          return active;
        }),
    );
    if (!ended) return 0;
    await this.notifyTechnician(ended.technicianUserId, {
      type: 'assignment.cancelled',
      title: 'Mission annulée',
      body: 'Le restaurateur a annulé la demande : la mission est retirée de votre liste.',
      link: '/technicien/affectations',
      data: { assignment_id: ended.id },
      dedupeKey: `assignment.cancelled:${ended.id}`,
      email: true,
    });
    return 1;
  }

  private async checkLate(
    assignment: Assignment,
    rule: DispatchSetting,
    now: Date,
  ): Promise<boolean> {
    const positions = await asDispatchSystem(
      async () =>
        await this.prisma.client.assignmentPosition.findMany({
          where: { assignmentId: assignment.id },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { distanceM: true, createdAt: true },
          take: 20,
        }),
    );
    const last = positions[0] ?? null;
    const earlier = last
      ? (positions.find(
          (p) => last.createdAt.getTime() - p.createdAt.getTime() >= 5 * 60_000,
        ) ?? null)
      : null;
    const toPosition = (p: { distanceM: number; createdAt: Date } | null) =>
      p ? { distanceM: p.distanceM, at: p.createdAt } : null;
    const decision = nextLateStep(
      {
        expectedArrivalAt: assignment.expectedArrivalAt,
        lateCheckAt: assignment.lateCheckAt,
        lateCheckDistanceM: assignment.lateCheckDistanceM,
        last: toPosition(last),
        earlier: toPosition(earlier),
      },
      rule.lateReplyMinutes,
      now,
    );
    if (decision.kind === 'none') return false;
    if (decision.kind === 'withdraw')
      return this.endAndRelaunch(assignment, 'NO_SHOW', null);

    const [request] = await asDispatchSystem(
      async () =>
        await this.requests.findAssigned([assignment.serviceRequestId]),
    );
    const guard = {
      id: assignment.id,
      status: 'ACTIVE' as const,
      arrivalConfirmedAt: null,
      onSiteSince: null,
      lateCheckAt: assignment.lateCheckAt,
    };
    const lateSince = assignment.lateSince ?? now;
    if (decision.kind === 'progress') {
      const expected = expectedArrival(now, decision.distanceM, rule);
      const { count } = await asDispatchSystem(
        async () =>
          await this.prisma.client.assignment.updateMany({
            where: guard,
            data: {
              expectedArrivalAt: expected,
              lateSince,
              lateCheckAt: null,
              lateCheckDistanceM: null,
            },
          }),
      );
      if (count !== 1) return false;
      if (request)
        await this.notifyClient(request, {
          type: 'service_request.technician_late',
          title: 'Le technicien est en retard',
          body: `Le technicien est en route mais en retard. Nouvelle arrivée prévue vers ${clock(expected)}. Vous pouvez annuler sans frais.`,
          link: `/demandes/${request.id}`,
          data: {
            service_request_id: request.id,
            assignment_id: assignment.id,
          },
          dedupeKey: `service_request.technician_late:${assignment.id}:${expected.toISOString()}`,
        });
      return true;
    }
    // Pas de progression visible : on demande au technicien s'il est toujours en route
    const { count } = await asDispatchSystem(
      async () =>
        await this.prisma.client.assignment.updateMany({
          where: guard,
          data: {
            lateSince,
            lateCheckAt: now,
            lateCheckDistanceM: decision.distanceM,
          },
        }),
    );
    if (count !== 1) return false;
    const replyBefore = new Date(
      now.getTime() + rule.lateReplyMinutes * 60_000,
    );
    await this.notifyTechnician(assignment.technicianUserId, {
      type: 'assignment.late_check',
      title: 'Êtes-vous toujours en route ?',
      body: `Votre arrivée était prévue vers ${clock(assignment.expectedArrivalAt ?? now)}. Confirmez que vous êtes en route avant ${clock(replyBefore)}, ou la demande sera proposée à d’autres techniciens.`,
      link: `/technicien/affectations/${assignment.id}`,
      data: { assignment_id: assignment.id },
      dedupeKey: `assignment.late_check:${assignment.id}:${now.toISOString()}`,
      email: true,
    });
    if (request)
      await this.notifyClient(request, {
        type: 'service_request.technician_late',
        title: 'Le technicien est en retard',
        body: 'Le technicien n’est pas arrivé à l’heure prévue. Nous lui demandons s’il est toujours en route ; sans réponse, la recherche sera relancée sans frais. Vous pouvez aussi annuler sans frais.',
        link: `/demandes/${request.id}`,
        data: { service_request_id: request.id, assignment_id: assignment.id },
        dedupeKey: `service_request.technician_late:${assignment.id}:${now.toISOString()}`,
      });
    return true;
  }

  /**
   * Fin de l'affectation par un désistement (R24) et relance de la demande sur toutes les zones, aux mêmes
   * frais. Renvoie faux si l'affectation n'était plus active ou si l'arrivée est déjà acquise.
   */
  private async endAndRelaunch(
    assignment: Assignment,
    reason: 'WITHDRAWN' | 'NO_SHOW',
    actorUserId: string | null,
  ): Promise<boolean> {
    const now = new Date();
    const ended = await asDispatchSystem(
      async () =>
        await this.prisma.client.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM app.service_requests WHERE id = ${assignment.serviceRequestId}::uuid FOR UPDATE`;
          const { count } = await tx.assignment.updateMany({
            where: {
              id: assignment.id,
              status: 'ACTIVE',
              arrivalConfirmedAt: null,
            },
            data: { status: 'ENDED', endedAt: now, endReason: reason },
          });
          if (count !== 1) return false;
          const relaunched = await this.requests.markRelaunchedAfterWithdrawal(
            tx,
            {
              id: assignment.serviceRequestId,
              organizationId: assignment.organizationId,
            },
            actorUserId,
            reason === 'NO_SHOW'
              ? 'Technicien absent à l’heure prévue, sans réponse'
              : 'Désistement du technicien',
          );
          if (!relaunched)
            throw conflict(
              'La demande n’est plus en attente du technicien',
              'request_not_assigned',
            );
          await this.recordEnd(tx, assignment, reason, actorUserId);
          return true;
        }),
    );
    if (!ended) return false;
    await this.dispatch.advance(assignment.serviceRequestId);
    const [request] = await asDispatchSystem(
      async () =>
        await this.requests.findAssigned([assignment.serviceRequestId]),
    );
    if (request)
      await this.notifyClient(request, {
        type: 'service_request.technician_withdrawn',
        title: 'Recherche relancée',
        body:
          reason === 'NO_SHOW'
            ? `Le technicien ne s’est pas présenté et n’a pas répondu. Nous relançons la recherche auprès de tous les techniciens pour « ${equipmentOf(request.equipmentSnapshot).displayName} », sans frais supplémentaires.`
            : `Le technicien s’est désisté. Nous relançons la recherche auprès de tous les techniciens pour « ${equipmentOf(request.equipmentSnapshot).displayName} », sans frais supplémentaires.`,
        link: `/demandes/${request.id}`,
        data: { service_request_id: request.id, assignment_id: assignment.id },
        dedupeKey: `service_request.technician_withdrawn:${assignment.id}`,
        email: true,
      });
    if (reason === 'NO_SHOW')
      await this.notifyTechnician(assignment.technicianUserId, {
        type: 'assignment.no_show',
        title: 'Mission retirée',
        body: 'Vous n’êtes pas arrivé à l’heure prévue et n’avez pas confirmé être en route : la mission a été proposée à d’autres techniciens. Aucun frais de déplacement ne vous est dû.',
        link: '/technicien/affectations',
        data: { assignment_id: assignment.id },
        dedupeKey: `assignment.no_show:${assignment.id}`,
        email: true,
      });
    return true;
  }

  private async recordEnd(
    tx: Tx,
    assignment: Assignment,
    reason: 'WITHDRAWN' | 'NO_SHOW' | 'CUSTOMER_CANCELLED',
    actorUserId: string | null,
  ): Promise<void> {
    await this.audit.record(
      {
        action: AuditAction.AssignmentEnded,
        resourceType: AuditResource.Assignment,
        resourceId: assignment.id,
        organizationId: assignment.organizationId,
        actorUserId,
        after: {
          service_request_id: assignment.serviceRequestId,
          reason,
          expected_arrival_at:
            assignment.expectedArrivalAt?.toISOString() ?? null,
          late_since: assignment.lateSince?.toISOString() ?? null,
        },
      },
      tx,
    );
  }

  /**
   * Distance de départ pour estimer le trajet : position envoyée, sinon dernière position récente, sinon (au
   * départ seulement) l'adresse de départ du profil, lue sous l'identité du technicien. Null : inconnue (adresse
   * de l'établissement non localisée).
   */
  private async originDistance(
    assignment: Assignment,
    request: AssignedRequestRow,
    position: PositionDto | undefined,
    now: Date,
    useServiceArea: boolean,
  ): Promise<number | null> {
    const target = placeOf(request.establishmentSnapshot).location;
    if (!target) return null;
    if (position) return distanceMeters(position, target);
    const last = await asDispatchSystem(
      async () =>
        await this.prisma.client.assignmentPosition.findFirst({
          where: {
            assignmentId: assignment.id,
            createdAt: { gte: new Date(now.getTime() - FRESH_POSITION_MS) },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { distanceM: true },
        }),
    );
    if (last) return last.distanceM;
    if (!useServiceArea) return null;
    const [area] = await this.prisma.client.$queryRaw<
      { latitude: number; longitude: number }[]
    >`
      SELECT app.ST_Y(location::app.geometry) AS latitude, app.ST_X(location::app.geometry) AS longitude
      FROM app.technician_service_areas WHERE technician_profile_id = ${assignment.technicianProfileId}::uuid`;
    return area ? distanceMeters(area, target) : null;
  }

  private async notifyTechnician(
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

  private async ownActive(id: string, userId: string): Promise<Assignment> {
    const assignment = await this.find(id);
    if (assignment.technicianUserId !== userId) throw NOT_ASSIGNED_TECHNICIAN();
    if (assignment.status !== 'ACTIVE')
      throw conflict('Cette affectation est terminée', 'assignment_ended');
    return assignment;
  }

  private async requestFor(
    assignment: Assignment,
  ): Promise<AssignedRequestRow> {
    const [request] = await this.requests.findAssigned([
      assignment.serviceRequestId,
    ]);
    if (!request) throw OUT_OF_SCOPE('assignment');
    return request;
  }

  /** Affectations décrites pour un utilisateur (actions vides s'il n'en est pas le technicien) : vue de l'équipe. */
  describe(
    assignments: Assignment[],
    userId: string,
  ): Promise<AssignmentDto[]> {
    return this.toDtos(assignments, userId);
  }

  private async toDtos(
    assignments: Assignment[],
    userId: string,
  ): Promise<AssignmentDto[]> {
    if (!assignments.length) return [];
    const [requests, rule, lastPositions, scheduled] = await Promise.all([
      this.requests.findAssigned(
        assignments
          .filter((a) => a.status === 'ACTIVE')
          .map((a) => a.serviceRequestId),
      ),
      this.settings.current(),
      this.lastDistances(assignments.map((a) => a.id)),
      this.awaitingScheduledStart(
        assignments.filter((a) => a.status === 'ACTIVE').map((a) => a.id),
      ),
    ]);
    const byId = new Map(requests.map((row) => [row.id, row]));
    return assignments.flatMap((assignment) => {
      const request = byId.get(assignment.serviceRequestId);
      return request
        ? [
            toAssignmentDto(
              assignment,
              request,
              rule,
              lastPositions.get(assignment.id) ?? null,
              userId,
              scheduled.has(assignment.id),
            ),
          ]
        : [];
    });
  }

  /** Distance de la dernière position de chaque affectation (positions lisibles par la diffusion seulement). */
  private async lastDistances(ids: string[]): Promise<Map<string, number>> {
    const rows = await asDispatchSystem(
      async () =>
        await this.prisma.client.assignmentPosition.findMany({
          where: { assignmentId: { in: ids } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          distinct: ['assignmentId'],
          select: { assignmentId: true, distanceM: true },
        }),
    );
    return new Map(rows.map((row) => [row.assignmentId, row.distanceM]));
  }

  private async technicianName(userId: string): Promise<string> {
    const user = await this.prisma.client.user.findUniqueOrThrow({
      where: { id: userId },
      select: { firstName: true, lastName: true },
    });
    return `${user.firstName} ${user.lastName.slice(0, 1)}.`;
  }

  /** Notification au créateur de la demande, après l'opération : un échec ne l'annule pas. */
  private async notifyClient(
    request: AssignedRequestRow,
    input: NotificationInput,
  ): Promise<void> {
    try {
      const creator = await this.prisma.client.user.findUniqueOrThrow({
        where: { id: request.createdById },
        select: { id: true, email: true, firstName: true },
      });
      await this.notifications.notify(creator, input);
    } catch (error) {
      this.logger.error(
        `Notification ${input.type} non créée : ${(error as Error).message}`,
      );
    }
  }
}

const CLOCK = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
});
/** Heure lisible : « 14:35 ». */
const clock = (date: Date) => CLOCK.format(date);

function toAssignmentDto(
  assignment: Assignment,
  request: AssignedRequestRow,
  rule: DispatchSetting,
  lastDistanceM: number | null,
  userId: string,
  awaitingScheduledStart: boolean,
): AssignmentDto {
  const place = (request.establishmentSnapshot ?? {}) as Record<
    string,
    string | null
  >;
  const field = (key: string) => place[key] ?? null;
  const mine =
    assignment.technicianUserId === userId && assignment.status === 'ACTIVE';
  const onTheWay = ON_THE_WAY_STATUSES.includes(request.status);
  const actions: string[] = [];
  if (mine && onTheWay && !assignment.travelStartedAt)
    actions.push('start_travel');
  if (mine && onTheWay && !assignment.arrivalConfirmedAt)
    actions.push('send_position', 'enter_start_code');
  const startPending = mine && awaitingScheduledStart;
  // La position continue de partir après la présence acquise : le démarrage sans code exige d'être encore sur place
  if (startPending) actions.push('send_position');
  // R24 : réponse à « toujours en route ? », et désistement tant que l'arrivée n'est pas acquise
  if (mine && onTheWay && !assignment.arrivalConfirmedAt) {
    if (assignment.lateCheckAt) actions.push('confirm_on_the_way');
    actions.push('withdraw');
  }
  const confirmsAt = (since: Date | null, confirmed: Date | null) =>
    since && !confirmed
      ? new Date(since.getTime() + rule.arrivalMinutes * 60_000).toISOString()
      : null;
  return {
    id: assignment.id,
    status: assignment.status,
    technician_user_id: assignment.technicianUserId,
    assigned_at: assignment.assignedAt.toISOString(),
    travel_started_at: assignment.travelStartedAt?.toISOString() ?? null,
    arrival: {
      status: arrivalState(
        assignment.onSiteSince,
        assignment.arrivalConfirmedAt,
      ),
      radius_m: rule.arrivalRadiusM,
      required_minutes: rule.arrivalMinutes,
      on_site_since: assignment.onSiteSince?.toISOString() ?? null,
      confirms_at: confirmsAt(
        assignment.onSiteSince,
        assignment.arrivalConfirmedAt,
      ),
      arrived_at: assignment.arrivedAt?.toISOString() ?? null,
      confirmed_at: assignment.arrivalConfirmedAt?.toISOString() ?? null,
      method: assignment.arrivalMethod,
      last_distance_m: lastDistanceM,
    },
    lateness: {
      expected_arrival_at: assignment.expectedArrivalAt?.toISOString() ?? null,
      late_since: assignment.lateSince?.toISOString() ?? null,
      reply_before: assignment.lateCheckAt
        ? new Date(
            assignment.lateCheckAt.getTime() + rule.lateReplyMinutes * 60_000,
          ).toISOString()
        : null,
    },
    scheduled_start: awaitingScheduledStart
      ? {
          status: arrivalState(
            assignment.startOnSiteSince,
            assignment.startPresenceConfirmedAt,
          ),
          on_site_since: assignment.startOnSiteSince?.toISOString() ?? null,
          confirms_at: confirmsAt(
            assignment.startOnSiteSince,
            assignment.startPresenceConfirmedAt,
          ),
          confirmed_at:
            assignment.startPresenceConfirmedAt?.toISOString() ?? null,
        }
      : null,
    service_request: {
      id: request.id,
      status: request.status,
      urgency: request.urgency,
      scheduled_for: request.scheduledFor?.toISOString() ?? null,
      description: request.description,
      equipment: (request.equipmentSnapshot ?? {}) as Record<string, unknown>,
      place: {
        city: field('city') ?? '',
        postal_code: field('postal_code') ?? '',
        name: field('name'),
        address_line1: field('address_line1'),
        address_line2: field('address_line2'),
        contact_name: field('contact_name'),
        contact_phone: field('contact_phone'),
        access_instructions: field('access_instructions'),
        has_access_photo: field('access_photo_file_id') !== null,
        kind: field('kind'),
      },
      travel_fee_cents: request.travelFeeCents,
      technician_fee_cents:
        assignment.technicianFeeCents ?? request.travelFeeCents,
      currency: request.currency ?? 'EUR',
      attachments: request.attachments.map(toAttachmentDto),
    },
    allowed_actions: actions,
  };
}
