import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { asInterventionsSystem } from '../../core/database/request-context.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { FinalPriceDto } from './dto/final-price.dto.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { AssignmentsService } from '../dispatch/assignments.service.js';
import { EquipmentHistoryService } from '../equipment/history.service.js';
import { detectFileType } from '../files/file-type.js';
import { FilesService, type UploadedFileData } from '../files/files.service.js';
import {
  NotificationsService,
  type NotificationInput,
} from '../notifications/notifications.service.js';
import { QuotesService } from '../quotes/quotes.service.js';
import type { AssignedRequestRow } from '../requests/service-requests.service.js';
import { ServiceRequestsService } from '../requests/service-requests.service.js';
import type {
  ClosureDto,
  InterventionDto,
  SaveInterventionReportDto,
} from './dto/intervention.dto.js';
import {
  canCloseWithReportOnly,
  MAX_INTERVENTION_PHOTOS,
  parisDay,
  partsSummary,
  readParts,
  REMINDER_EVERY_MS,
  reminderDue,
  STARTABLE_QUOTE_STATUSES,
  technicianActions,
} from './intervention-rules.js';

export const INTERVENTION_READ = 'intervention.read';
export const INTERVENTION_UPDATE = 'intervention.update';

const INTERVENTION_INCLUDE = {
  photos: {
    where: { archivedAt: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: {
      file: {
        select: {
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          purgedAt: true,
        },
      },
    },
  },
} satisfies Prisma.InterventionInclude;
type InterventionRow = Prisma.InterventionGetPayload<{
  include: typeof INTERVENTION_INCLUDE;
}>;

const conflict = (detail: string, code: string) =>
  new ApiException(HttpStatus.CONFLICT, detail, code);
const invalid = (detail: string, code: string) =>
  new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, detail, code);
const INTERVENTION_NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Aucune intervention pour cette demande',
    'intervention_not_found',
  );
const PHOTO_NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Photo introuvable',
    'photo_not_found',
  );
const NOT_STARTED = () =>
  conflict(
    'L’intervention est terminée : le compte rendu ne peut plus changer',
    'intervention_completed',
  );

/**
 * Intervention, compte rendu et clôture (F16). Le technicien affecté démarre l'intervention sur un devis accepté
 * (immédiat) ou planifié (code de démarrage donné par le restaurateur), remplit le compte rendu (travaux faits,
 * remise en service, remarque, pièces remplacées), ajoute ses photos avant / après, puis déclare la fin : la
 * demande est clôturée sans validation du restaurateur (contestation : F24), l'affectation se termine et une
 * entrée VERIFIED est ajoutée à l'historique de l'équipement. Sans devis, ou devis refusé ou expiré, il clôture
 * la demande avec le seul rapport de diagnostic. Seul module qui écrit dans interventions et intervention_photos.
 */
@Injectable()
export class InterventionsService {
  private readonly logger = new Logger(InterventionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly assignments: AssignmentsService,
    private readonly quotes: QuotesService,
    private readonly requests: ServiceRequestsService,
    private readonly history: EquipmentHistoryService,
    private readonly files: FilesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ lecture

  /** Intervention d'une affectation (technicien) ; 404 si elle n'a pas démarré. */
  async forAssignment(
    assignmentId: string,
    userId: string,
  ): Promise<InterventionDto> {
    const assignment = await this.assignments.find(assignmentId);
    const row = await this.prisma.client.intervention.findUnique({
      where: { assignmentId },
      include: INTERVENTION_INCLUDE,
    });
    if (!row) throw INTERVENTION_NOT_FOUND();
    return toDto(row, assignment.technicianUserId === userId);
  }

  /**
   * Prix final d'une demande clôturée (restaurateur) : déplacement + devis réalisé (version figée au démarrage),
   * ou le déplacement seul si la demande a été clôturée avec le seul rapport.
   */
  async finalPrice(serviceRequestId: string): Promise<FinalPriceDto> {
    const request = await this.prisma.client.serviceRequest.findUnique({
      where: { id: serviceRequestId },
      select: { status: true, travelFeeCents: true, currency: true },
    });
    if (!request)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Demande introuvable',
        'not_found',
      );
    if (request.status !== 'COMPLETED')
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Le prix final est connu à la clôture de la demande',
        'request_not_completed',
      );
    const done = await this.prisma.client.intervention.findFirst({
      where: { serviceRequestId, status: 'COMPLETED' },
      orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
      select: { quoteId: true, quoteVersion: true },
    });
    const version = done
      ? await this.prisma.client.quoteVersion.findFirst({
          where: { quoteId: done.quoteId, number: done.quoteVersion },
          select: {
            subtotalCents: true,
            vatCents: true,
            totalCents: true,
            travelFeeCents: true,
            currency: true,
          },
        })
      : null;
    const travel = version?.travelFeeCents ?? request.travelFeeCents ?? 0;
    return {
      travel_fee_cents: travel,
      quote_total_cents: version?.totalCents ?? null,
      quote_subtotal_cents: version?.subtotalCents ?? null,
      quote_vat_cents: version?.vatCents ?? null,
      total_cents: travel + (version?.totalCents ?? 0),
      currency: version?.currency ?? request.currency ?? 'EUR',
    };
  }

  /** Intervention d'une demande (restaurateur), la plus récente. */
  async forRequest(serviceRequestId: string): Promise<InterventionDto> {
    const row = await this.prisma.client.intervention.findFirst({
      where: { serviceRequestId },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      include: INTERVENTION_INCLUDE,
    });
    if (!row) throw INTERVENTION_NOT_FOUND();
    return toDto(row, false);
  }

  /** Lien temporaire vers une photo (technicien de l'affectation ou restaurateur), lue sous RLS. */
  async photoLink(
    where: { assignmentId: string } | { serviceRequestId: string },
    photoId: string,
  ): Promise<{ url: string; expires_at: string }> {
    const photo = await this.prisma.client.interventionPhoto.findFirst({
      where: { id: photoId, archivedAt: null, intervention: where },
      select: { fileId: true, technicianOrganizationId: true },
    });
    if (!photo) throw PHOTO_NOT_FOUND();
    const link = await this.files.signedUrl(photo.fileId, {
      reader: 'assignmentId' in where ? photo.technicianOrganizationId : null,
    });
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
  }

  // ------------------------------------------------------------------ technicien

  /**
   * Démarre l'intervention : devis accepté (immédiat, technicien déjà sur place) ou planifié (10 minutes de
   * présence sur place, ou code du restaurateur vérifié sans être lu).
   * Le prix est celui de la version du devis en vigueur ; les pièces prévues au devis préremplissent le compte rendu.
   */
  async start(
    assignmentId: string,
    userId: string,
    startCode: string | undefined,
  ): Promise<InterventionDto> {
    const { assignment, request } = await this.assignments.requireArrived(
      assignmentId,
      userId,
    );
    ensureInProgress(request);
    const existing = await this.prisma.client.intervention.findUnique({
      where: { assignmentId },
      select: { id: true },
    });
    if (existing)
      throw conflict(
        'L’intervention a déjà démarré',
        'intervention_already_started',
      );
    const quote = await this.quotes.findForIntervention(assignmentId);
    if (
      !quote ||
      !(STARTABLE_QUOTE_STATUSES as readonly string[]).includes(quote.status)
    )
      throw conflict(
        'L’intervention démarre sur un devis accepté ou planifié',
        'quote_not_accepted',
      );
    const scheduled = quote.status === 'SCHEDULED';
    // Planifiée : 10 minutes de présence sur place, ou code du restaurateur ; immédiate : déjà sur place
    const startMethod = scheduled
      ? await this.assignments.verifyScheduledStart(assignment, startCode)
      : 'IMMEDIATE';

    const row = await this.prisma.client.$transaction(async (tx) => {
      const created = await tx.intervention.create({
        data: {
          organizationId: assignment.organizationId,
          serviceRequestId: assignment.serviceRequestId,
          assignmentId,
          technicianOrganizationId: assignment.technicianOrganizationId,
          technicianUserId: userId,
          quoteId: quote.id,
          quoteVersion: quote.version,
          scheduled,
          startMethod,
          replacedParts: quote.parts.map((part) => ({
            label: part.label,
            reference: null,
            quantity: part.quantity,
          })),
        },
        include: INTERVENTION_INCLUDE,
      });
      await this.audit.record(
        {
          action: AuditAction.InterventionStarted,
          resourceType: AuditResource.Intervention,
          resourceId: created.id,
          organizationId: assignment.organizationId,
          actorUserId: userId,
          after: {
            service_request_id: assignment.serviceRequestId,
            quote_id: quote.id,
            quote_version: quote.version,
            scheduled,
            start_method: startMethod,
          },
        },
        tx,
      );
      return created;
    });
    await this.notify(request, {
      type: 'intervention.started',
      title: 'Intervention commencée',
      body: 'Le technicien a commencé la réparation.',
      link: `/demandes/${request.id}`,
      data: { service_request_id: request.id, intervention_id: row.id },
      dedupeKey: `intervention.started:${row.id}`,
    });
    return toDto(row, true);
  }

  /** Compte rendu (remplace le précédent) tant que l'intervention n'est pas terminée. */
  async saveReport(
    assignmentId: string,
    userId: string,
    input: SaveInterventionReportDto,
  ): Promise<InterventionDto> {
    const intervention = await this.ownStarted(assignmentId, userId);
    const row = await this.prisma.client.intervention.update({
      where: { id: intervention.id },
      data: {
        workDone: input.work_done,
        backInService: input.back_in_service,
        remark: input.remark ?? null,
        replacedParts: input.replaced_parts.map((part) => ({
          label: part.label,
          reference: part.reference ?? null,
          quantity: part.quantity,
        })),
      },
      include: INTERVENTION_INCLUDE,
    });
    return toDto(row, true);
  }

  /** Photo avant / après (image seulement, 10 Mo, 20 au plus) : fichier de l'organisation du technicien. */
  async addPhoto(
    assignmentId: string,
    userId: string,
    kind: 'BEFORE' | 'AFTER',
    upload: UploadedFileData | undefined,
  ): Promise<InterventionDto> {
    const intervention = await this.ownStarted(assignmentId, userId);
    if (
      upload?.buffer.length &&
      !detectFileType(upload.buffer)?.startsWith('image/')
    )
      throw invalid(
        'Seules les photos sont acceptées : JPEG, PNG, WebP ou HEIC',
        'unsupported_file_type',
      );
    const prepared = await this.files.prepare(upload);
    await this.prisma.client.$transaction(async (tx) => {
      const count = await tx.interventionPhoto.count({
        where: { interventionId: intervention.id, archivedAt: null },
      });
      if (count >= MAX_INTERVENTION_PHOTOS)
        throw conflict(
          `${MAX_INTERVENTION_PHOTOS} photos au plus par intervention`,
          'too_many_photos',
        );
      const file = await this.files.store(
        tx,
        intervention.technicianOrganizationId,
        userId,
        prepared,
        { ephemeral: true },
      );
      await tx.interventionPhoto.create({
        data: {
          organizationId: intervention.organizationId,
          interventionId: intervention.id,
          technicianOrganizationId: intervention.technicianOrganizationId,
          fileId: file.id,
          kind,
          createdById: userId,
        },
      });
    });
    return this.forAssignment(assignmentId, userId);
  }

  /** Retire une photo avant la fin (le fichier est conservé). */
  async removePhoto(
    assignmentId: string,
    userId: string,
    photoId: string,
  ): Promise<InterventionDto> {
    const intervention = await this.ownStarted(assignmentId, userId);
    const { count } = await this.prisma.client.interventionPhoto.updateMany({
      where: {
        id: photoId,
        interventionId: intervention.id,
        archivedAt: null,
      },
      data: { archivedAt: new Date() },
    });
    if (count !== 1) throw PHOTO_NOT_FOUND();
    return this.forAssignment(assignmentId, userId);
  }

  /**
   * Fin de l'intervention (compte rendu complet) : demande clôturée sans validation du restaurateur, affectation
   * terminée, entrée VERIFIED dans l'historique de l'équipement. Le restaurateur est prévenu (et par e-mail).
   */
  async complete(
    assignmentId: string,
    userId: string,
    now = new Date(),
  ): Promise<InterventionDto> {
    const intervention = await this.ownStarted(assignmentId, userId);
    if (intervention.workDone === null || intervention.backInService === null)
      throw conflict(
        'Le compte rendu doit être rempli avant de terminer',
        'report_incomplete',
      );
    // Lue avant la clôture : le technicien perd ensuite la lecture de la demande
    const { request } = await this.assignments.requireArrived(
      assignmentId,
      userId,
    );
    ensureInProgress(request);
    const parts = readParts(intervention.replacedParts);
    await asInterventionsSystem(
      async () =>
        await this.prisma.client.$transaction(async (tx) => {
          const { count } = await tx.intervention.updateMany({
            where: { id: intervention.id, status: 'STARTED' },
            data: { status: 'COMPLETED', completedAt: now },
          });
          if (count !== 1) throw NOT_STARTED();
          await this.closeRequest(tx, request, assignmentId, userId, now);
          await this.history.recordVerified(tx, {
            organizationId: request.organizationId,
            equipmentId: request.equipmentId,
            kind: parts.length ? 'PART_REPLACEMENT' : 'REPAIR',
            occurredOn: parisDay(now),
            description: intervention.workDone ?? '',
            replacedParts: partsSummary(parts),
            interventionId: intervention.id,
            createdById: userId,
          });
          await this.audit.record(
            {
              action: AuditAction.InterventionCompleted,
              resourceType: AuditResource.Intervention,
              resourceId: intervention.id,
              organizationId: request.organizationId,
              actorUserId: userId,
              after: {
                service_request_id: request.id,
                back_in_service: intervention.backInService,
                replaced_parts: parts.length,
              },
            },
            tx,
          );
        }),
    );
    await this.notify(request, {
      type: 'intervention.completed',
      title: 'Intervention terminée',
      body: intervention.backInService
        ? 'Le technicien a terminé la réparation : l’équipement est remis en service. Consultez son compte rendu.'
        : 'Le technicien a terminé son intervention, mais l’équipement n’est pas remis en service. Consultez son compte rendu.',
      link: `/demandes/${request.id}`,
      data: {
        service_request_id: request.id,
        intervention_id: intervention.id,
      },
      dedupeKey: `intervention.completed:${intervention.id}`,
      email: true,
    });
    return this.forAssignment(assignmentId, userId);
  }

  /**
   * Clôture avec le seul rapport de diagnostic : sans devis, devis refusé ou expiré. L'historique de l'équipement
   * reçoit le constat (panne vérifiée).
   */
  async closeWithReport(
    assignmentId: string,
    userId: string,
    now = new Date(),
  ): Promise<ClosureDto> {
    const { request } = await this.assignments.requireArrived(
      assignmentId,
      userId,
    );
    ensureInProgress(request);
    const diagnosis = await this.prisma.client.diagnosticReport.findUnique({
      where: { assignmentId },
      select: { findings: true },
    });
    if (!diagnosis)
      throw conflict(
        'Le rapport de diagnostic doit être envoyé avant de clôturer',
        'diagnosis_required',
      );
    const started = await this.prisma.client.intervention.findUnique({
      where: { assignmentId },
      select: { id: true },
    });
    const quote = await this.quotes.findForIntervention(assignmentId);
    if (started || !canCloseWithReportOnly(quote?.status ?? null))
      throw conflict(
        'Clôture avec le seul rapport : sans devis, ou devis refusé ou expiré',
        'closure_not_allowed',
      );
    await asInterventionsSystem(
      async () =>
        await this.prisma.client.$transaction(async (tx) => {
          await this.closeRequest(tx, request, assignmentId, userId, now);
          await this.history.recordVerified(tx, {
            organizationId: request.organizationId,
            equipmentId: request.equipmentId,
            kind: 'BREAKDOWN',
            occurredOn: parisDay(now),
            description: diagnosis.findings,
            replacedParts: null,
            interventionId: null,
            createdById: userId,
          });
          await this.audit.record(
            {
              action: AuditAction.ServiceRequestClosed,
              resourceType: AuditResource.Assignment,
              resourceId: assignmentId,
              organizationId: request.organizationId,
              actorUserId: userId,
              after: {
                service_request_id: request.id,
                quote_status: quote?.status ?? null,
              },
            },
            tx,
          );
        }),
    );
    await this.notify(request, {
      type: 'service_request.closed',
      title: 'Demande clôturée',
      body: 'Le technicien a clôturé la demande avec son rapport de diagnostic, sans réparation.',
      link: `/demandes/${request.id}`,
      data: { service_request_id: request.id },
      dedupeKey: `service_request.closed:${request.id}`,
      email: true,
    });
    return {
      service_request_id: request.id,
      status: 'COMPLETED',
      closed_at: now.toISOString(),
    };
  }

  // ------------------------------------------------------------------ relances (worker, R22)

  /**
   * Relance le technicien d'une intervention démarrée depuis 3 h (puis toutes les 3 h) : toujours en cours ?
   * Sinon, la clôturer avec le compte rendu ; le versement n'est fait qu'à la clôture. Renvoie le nombre de relances.
   */
  async remind(now = new Date()): Promise<number> {
    const due = await asInterventionsSystem(
      async () =>
        await this.prisma.client.intervention.findMany({
          where: {
            status: 'STARTED',
            startedAt: { lte: new Date(now.getTime() - REMINDER_EVERY_MS) },
          },
          select: {
            id: true,
            assignmentId: true,
            serviceRequestId: true,
            startedAt: true,
            lastReminderAt: true,
            remindersSent: true,
            technicianUser: {
              select: { id: true, email: true, firstName: true },
            },
          },
          orderBy: { startedAt: 'asc' },
          take: 200,
        }),
    );
    let count = 0;
    for (const row of due) {
      if (!reminderDue(row.startedAt, row.lastReminderAt, now)) continue;
      // Mise à jour conditionnelle : une seule relance même avec plusieurs passages simultanés
      const { count: claimed } = await asInterventionsSystem(
        async () =>
          await this.prisma.client.intervention.updateMany({
            where: {
              id: row.id,
              status: 'STARTED',
              remindersSent: row.remindersSent,
            },
            data: { remindersSent: { increment: 1 }, lastReminderAt: now },
          }),
      );
      if (claimed !== 1) continue;
      try {
        await this.notifications.notify(row.technicianUser, {
          type: 'intervention.reminder',
          title: 'Intervention toujours en cours ?',
          body: 'Si elle est terminée, clôturez-la et envoyez le compte rendu : le versement n’est fait qu’à la clôture.',
          link: `/technicien/affectations/${row.assignmentId}`,
          data: {
            service_request_id: row.serviceRequestId,
            intervention_id: row.id,
          },
          dedupeKey: `intervention.reminder:${row.id}:${row.remindersSent + 1}`,
          email: true,
        });
        count += 1;
      } catch (error) {
        this.logger.error(
          `Relance de l'intervention ${row.id} non envoyée : ${(error as Error).message}`,
        );
      }
    }
    return count;
  }

  // ------------------------------------------------------------------ interne

  private async closeRequest(
    tx: Prisma.TransactionClient,
    request: AssignedRequestRow,
    assignmentId: string,
    userId: string,
    now: Date,
  ): Promise<void> {
    const closed =
      (await this.requests.markCompleted(tx, request, userId)) &&
      (await this.assignments.markCompleted(tx, assignmentId, now));
    if (!closed)
      throw conflict(
        'La demande n’est plus en cours',
        'request_not_in_progress',
      );
  }

  /** Intervention démarrée de l'affectation, dont l'utilisateur est le technicien. */
  private async ownStarted(assignmentId: string, userId: string) {
    const assignment = await this.assignments.find(assignmentId);
    if (assignment.technicianUserId !== userId)
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'Seul le technicien affecté peut faire cette action',
        'not_assigned_technician',
      );
    const intervention = await this.prisma.client.intervention.findUnique({
      where: { assignmentId },
    });
    if (!intervention) throw INTERVENTION_NOT_FOUND();
    if (intervention.status !== 'STARTED') throw NOT_STARTED();
    return intervention;
  }

  /** Notification au restaurateur auteur de la demande ; un échec n'annule pas l'opération. */
  private async notify(
    request: AssignedRequestRow,
    input: NotificationInput,
  ): Promise<void> {
    try {
      const recipient = await this.prisma.client.user.findUniqueOrThrow({
        where: { id: request.createdById },
        select: { id: true, email: true, firstName: true },
      });
      await this.notifications.notify(recipient, input);
    } catch (error) {
      this.logger.error(
        `Notification ${input.type} non créée : ${(error as Error).message}`,
      );
    }
  }
}

function ensureInProgress(request: AssignedRequestRow): void {
  if (request.status !== 'IN_PROGRESS')
    throw conflict('La demande n’est plus en cours', 'request_not_in_progress');
}

function toDto(row: InterventionRow, isTechnician: boolean): InterventionDto {
  return {
    id: row.id,
    service_request_id: row.serviceRequestId,
    assignment_id: row.assignmentId,
    quote_id: row.quoteId,
    quote_version: row.quoteVersion,
    scheduled: row.scheduled,
    start_method: row.startMethod,
    status: row.status,
    started_at: row.startedAt.toISOString(),
    completed_at: row.completedAt?.toISOString() ?? null,
    work_done: row.workDone,
    back_in_service: row.backInService,
    remark: row.remark,
    replaced_parts: readParts(row.replacedParts),
    photos: row.photos.map((photo) => ({
      id: photo.id,
      kind: photo.kind,
      original_name: photo.file.originalName,
      mime_type: photo.file.mimeType,
      size_bytes: photo.file.sizeBytes,
      expired: photo.file.purgedAt !== null,
      created_at: photo.createdAt.toISOString(),
    })),
    allowed_actions: isTechnician
      ? technicianActions(row.status, row, row.photos.length)
      : [],
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}
