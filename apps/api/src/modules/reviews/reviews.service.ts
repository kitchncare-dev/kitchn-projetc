import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import { Prisma } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { AssignmentsService } from '../dispatch/assignments.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import { OUT_OF_SCOPE } from '../organizations/organization-access.service.js';
import { ServiceRequestsService } from '../requests/service-requests.service.js';
import type {
  AdminReviewReportDto,
  CreateReviewDto,
  PaginatedReceivedReviewsDto,
  ReceivedReviewDto,
  ReviewDto,
  ReviewableRequestDto,
  ReviewStateDto,
} from './dto/review.dto.js';
import {
  normalizeComment,
  REVIEW_PERIOD_MS,
  reviewActions,
  reviewDeadline,
} from './review-rules.js';

export const REQUEST_REVIEW = 'request.review';

const REVIEW_SELECT = {
  id: true,
  assignmentId: true,
  punctualityRating: true,
  competenceRating: true,
  comment: true,
  commentHiddenAt: true,
  createdAt: true,
} satisfies Prisma.ServiceRequestReviewSelect;
type ReviewRow = Prisma.ServiceRequestReviewGetPayload<{
  select: typeof REVIEW_SELECT;
}>;
const RECEIVED_SELECT = {
  ...REVIEW_SELECT,
  reports: { select: { createdAt: true, resolution: true } },
} satisfies Prisma.ServiceRequestReviewSelect;
type ReceivedRow = Prisma.ServiceRequestReviewGetPayload<{
  select: typeof RECEIVED_SELECT;
}>;
const REPORT_SELECT = {
  id: true,
  reason: true,
  resolution: true,
  resolvedAt: true,
  createdAt: true,
  review: {
    select: {
      id: true,
      technicianOrganizationId: true,
      technicianUserId: true,
      punctualityRating: true,
      competenceRating: true,
      comment: true,
      commentHiddenAt: true,
      createdAt: true,
    },
  },
} satisfies Prisma.ReviewReportSelect;
type ReportRow = Prisma.ReviewReportGetPayload<{
  select: typeof REPORT_SELECT;
}>;

const conflict = (detail: string, code: string) =>
  new ApiException(HttpStatus.CONFLICT, detail, code);
const NOT_COMPLETED = () =>
  conflict(
    'L’intervention n’est pas clôturée : vous pourrez la noter une fois terminée',
    'request_not_completed',
  );
const ALREADY_REVIEWED = () =>
  conflict('Cette intervention a déjà été notée', 'review_already_given');
const REVIEW_NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Avis introuvable',
    'review_not_found',
  );

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

/**
 * Avis sur une intervention clôturée (F23) : le créateur de la demande note, dans la semaine qui suit la clôture,
 * la ponctualité et l'efficacité/compétence du technicien (1 à 5) avec un commentaire facultatif ; le technicien
 * est prévenu, lit ses avis en détail et peut en signaler un (injure) ; l'administration conserve l'avis ou masque
 * son commentaire. Un avis par demande, jamais modifié (hors masquage). Seul module qui écrit dans
 * service_request_reviews et review_reports.
 */
@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly assignments: AssignmentsService,
    private readonly requests: ServiceRequestsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ restaurateur

  /** Avis de la demande (null s'il n'est pas donné), fin du délai et action permise à l'utilisateur. */
  async forRequest(
    access: OrganizationAccess,
    serviceRequestId: string,
    userId: string,
  ): Promise<ReviewStateDto> {
    const [completed, row, creatorId] = await Promise.all([
      this.assignments.completedForRequest(serviceRequestId),
      this.prisma.client.serviceRequestReview.findUnique({
        where: { serviceRequestId },
        select: { ...REVIEW_SELECT, author: { select: { firstName: true } } },
      }),
      this.creatorOf(serviceRequestId),
    ]);
    const completedAt = completed ? completedAtOf(completed) : null;
    return {
      review: row ? toDto(row, row.author.firstName) : null,
      deadline: completedAt ? reviewDeadline(completedAt).toISOString() : null,
      allowed_actions: reviewActions({
        completedAt,
        alreadyReviewed: Boolean(row),
        isCreator: creatorId === userId,
        canReview: access.permissions.has(REQUEST_REVIEW),
        now: new Date(),
      }),
    };
  }

  /**
   * Demandes que l'utilisateur peut encore noter (créateur, terminées depuis moins d'une semaine, pas encore
   * notées) : bouton « Noter » de la liste des demandes clôturées.
   */
  async reviewable(
    access: OrganizationAccess,
    userId: string,
  ): Promise<ReviewableRequestDto[]> {
    if (!access.permissions.has(REQUEST_REVIEW)) return [];
    const now = new Date();
    const ids = await this.requests.completedCreatedBy(
      access.organization.id,
      userId,
      new Date(now.getTime() - REVIEW_PERIOD_MS),
    );
    const [completed, reviewed] = await Promise.all([
      this.assignments.completedForRequests(ids),
      this.prisma.client.serviceRequestReview.findMany({
        where: { serviceRequestId: { in: ids } },
        select: { serviceRequestId: true },
      }),
    ]);
    const done = new Set(reviewed.map((row) => row.serviceRequestId));
    return completed
      .filter((row) => !done.has(row.serviceRequestId))
      .map((row) => ({
        service_request_id: row.serviceRequestId,
        deadline: reviewDeadline(completedAtOf(row)),
      }))
      .filter((row) => now < row.deadline)
      .sort((a, b) => a.deadline.getTime() - b.deadline.getTime())
      .map((row) => ({
        service_request_id: row.service_request_id,
        deadline: row.deadline.toISOString(),
      }));
  }

  /**
   * Note l'intervention clôturée : 409 avant la clôture, après le délai d'une semaine ou si elle est déjà notée ;
   * 403 si l'utilisateur n'a pas créé la demande. Le technicien est prévenu.
   */
  async create(
    serviceRequestId: string,
    userId: string,
    input: CreateReviewDto,
  ): Promise<ReviewDto> {
    const assignment =
      await this.assignments.completedForRequest(serviceRequestId);
    if (!assignment) throw NOT_COMPLETED();
    if ((await this.creatorOf(serviceRequestId)) !== userId)
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'Seule la personne qui a créé la demande peut noter l’intervention',
        'review_not_creator',
      );
    if (new Date() >= reviewDeadline(completedAtOf(assignment)))
      throw conflict(
        'Le délai pour noter cette intervention est dépassé (une semaine après la clôture)',
        'review_period_over',
      );
    let row: ReviewRow & { author: { firstName: string } };
    try {
      row = await this.prisma.client.serviceRequestReview.create({
        data: {
          organizationId: assignment.organizationId,
          serviceRequestId,
          assignmentId: assignment.id,
          technicianOrganizationId: assignment.technicianOrganizationId,
          technicianUserId: assignment.technicianUserId,
          authorUserId: userId,
          punctualityRating: input.punctuality_rating,
          competenceRating: input.competence_rating,
          comment: normalizeComment(input.comment),
        },
        select: { ...REVIEW_SELECT, author: { select: { firstName: true } } },
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw ALREADY_REVIEWED();
      throw error;
    }
    await this.notifyTechnician(assignment.technicianUserId, assignment.id);
    return toDto(row, row.author.firstName);
  }

  // ------------------------------------------------------------------ technicien

  /** Avis de l'intervention d'une affectation (organisation du technicien), null s'il n'est pas donné. */
  async forAssignment(assignmentId: string): Promise<ReceivedReviewDto | null> {
    await this.assignments.find(assignmentId); // 404 hors de l'organisation
    const row = await this.prisma.client.serviceRequestReview.findUnique({
      where: { assignmentId },
      select: RECEIVED_SELECT,
    });
    return row ? toReceived(row) : null;
  }

  /** Avis reçus par le technicien connecté, les plus récents d'abord, avec ses moyennes. */
  async received(
    userId: string,
    page: Page,
  ): Promise<PaginatedReceivedReviewsDto> {
    const where = { technicianUserId: userId };
    const [rows, total, averages] = await Promise.all([
      this.prisma.client.serviceRequestReview.findMany({
        where,
        select: RECEIVED_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...page,
      }),
      this.prisma.client.serviceRequestReview.count({ where }),
      this.prisma.client.serviceRequestReview.aggregate({
        where,
        _avg: { punctualityRating: true, competenceRating: true },
      }),
    ]);
    const round = (value: number | null) =>
      value === null ? null : Math.round(value * 10) / 10;
    return {
      items: rows.map(toReceived),
      total,
      punctuality_average: round(averages._avg.punctualityRating),
      competence_average: round(averages._avg.competenceRating),
    };
  }

  /** Signale l'avis d'une affectation (injure) : une fois ; l'administration le traite. */
  async report(
    assignmentId: string,
    userId: string,
    reason: string | null | undefined,
  ): Promise<ReceivedReviewDto> {
    const assignment = await this.assignments.find(assignmentId);
    const review = await this.prisma.client.serviceRequestReview.findUnique({
      where: { assignmentId },
      select: { id: true },
    });
    if (!review) throw REVIEW_NOT_FOUND();
    try {
      await this.prisma.client.reviewReport.create({
        data: {
          reviewId: review.id,
          technicianOrganizationId: assignment.technicianOrganizationId,
          reporterUserId: userId,
          reason: normalizeComment(reason),
        },
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw conflict('Cet avis est déjà signalé', 'review_already_reported');
      throw error;
    }
    const row = await this.prisma.client.serviceRequestReview.findUniqueOrThrow(
      { where: { assignmentId }, select: RECEIVED_SELECT },
    );
    return toReceived(row);
  }

  // ------------------------------------------------------------------ administration

  /** Signalements en attente (par défaut, les plus anciens d'abord) ou traités (les plus récents d'abord). */
  async reports(
    status: 'OPEN' | 'RESOLVED',
    page: Page,
  ): Promise<Paginated<AdminReviewReportDto>> {
    const where: Prisma.ReviewReportWhereInput =
      status === 'OPEN' ? { resolvedAt: null } : { resolvedAt: { not: null } };
    const [rows, total] = await Promise.all([
      this.prisma.client.reviewReport.findMany({
        where,
        select: REPORT_SELECT,
        orderBy:
          status === 'OPEN'
            ? [{ createdAt: 'asc' }, { id: 'asc' }]
            : [{ resolvedAt: 'desc' }, { id: 'desc' }],
        ...page,
      }),
      this.prisma.client.reviewReport.count({ where }),
    ]);
    return { items: rows.map(toAdminReport), total };
  }

  /** Traite un signalement : avis conservé, ou commentaire masqué (les notes restent). Audité. */
  async resolve(
    id: string,
    resolution: 'KEPT' | 'COMMENT_HIDDEN',
    adminId: string,
  ): Promise<AdminReviewReportDto> {
    return this.prisma.client.$transaction(async (tx) => {
      const now = new Date();
      const { count } = await tx.reviewReport.updateMany({
        where: { id, resolvedAt: null },
        data: { resolution, resolvedAt: now, resolvedById: adminId },
      });
      if (!count) {
        const exists = await tx.reviewReport.findUnique({ where: { id } });
        if (!exists)
          throw new ApiException(
            HttpStatus.NOT_FOUND,
            'Signalement introuvable',
            'review_report_not_found',
          );
        throw conflict(
          'Ce signalement est déjà traité',
          'review_report_already_resolved',
        );
      }
      const report = await tx.reviewReport.findUniqueOrThrow({
        where: { id },
        select: REPORT_SELECT,
      });
      if (resolution === 'COMMENT_HIDDEN')
        await tx.serviceRequestReview.update({
          where: { id: report.review.id },
          data: { commentHiddenAt: now },
        });
      await this.audit.record(
        {
          action: AuditAction.ReviewReportResolved,
          resourceType: AuditResource.ReviewReport,
          resourceId: id,
          actorUserId: adminId,
          organizationId: report.review.technicianOrganizationId,
          after: { resolution },
        },
        tx,
      );
      return toAdminReport({
        ...report,
        review: {
          ...report.review,
          commentHiddenAt:
            resolution === 'COMMENT_HIDDEN'
              ? now
              : report.review.commentHiddenAt,
        },
      });
    });
  }

  // ------------------------------------------------------------------ interne

  private async creatorOf(serviceRequestId: string): Promise<string | null> {
    const [request] = await this.requests.findAssigned([serviceRequestId]);
    if (!request) throw OUT_OF_SCOPE('service_request');
    return request.createdById;
  }

  /** Notification au technicien noté ; un échec n'annule pas l'avis. */
  private async notifyTechnician(
    technicianUserId: string,
    assignmentId: string,
  ): Promise<void> {
    try {
      const recipient = await this.prisma.client.user.findUniqueOrThrow({
        where: { id: technicianUserId },
        select: { id: true, email: true, firstName: true },
      });
      await this.notifications.notify(recipient, {
        type: 'review.created',
        title: 'Nouvel avis',
        body: 'Le client a noté votre intervention. Consultez son avis.',
        link: `/technicien/affectations/${assignmentId}#avis`,
        data: { assignment_id: assignmentId },
        dedupeKey: `review.created:${assignmentId}`,
      });
    } catch (error) {
      this.logger.error(
        `Notification review.created non créée : ${(error as Error).message}`,
      );
    }
  }
}

/** Date de clôture d'une affectation terminée. */
function completedAtOf(assignment: {
  endedAt: Date | null;
  updatedAt: Date;
}): Date {
  return assignment.endedAt ?? assignment.updatedAt;
}

function toDto(row: ReviewRow, authorFirstName: string | null): ReviewDto {
  const hidden = row.commentHiddenAt !== null;
  return {
    id: row.id,
    punctuality_rating: row.punctualityRating,
    competence_rating: row.competenceRating,
    comment: hidden ? null : row.comment,
    comment_hidden: hidden,
    author_first_name: authorFirstName,
    created_at: row.createdAt.toISOString(),
  };
}

function toReceived(row: ReceivedRow): ReceivedReviewDto {
  const [report] = row.reports;
  return {
    ...toDto(row, null),
    assignment_id: row.assignmentId,
    report: report
      ? {
          created_at: report.createdAt.toISOString(),
          resolution: report.resolution,
        }
      : null,
    allowed_actions: report ? [] : ['report'],
  };
}

function toAdminReport(row: ReportRow): AdminReviewReportDto {
  return {
    id: row.id,
    review_id: row.review.id,
    technician_organization_id: row.review.technicianOrganizationId,
    technician_user_id: row.review.technicianUserId,
    punctuality_rating: row.review.punctualityRating,
    competence_rating: row.review.competenceRating,
    comment: row.review.comment,
    comment_hidden: row.review.commentHiddenAt !== null,
    reason: row.reason,
    reviewed_at: row.review.createdAt.toISOString(),
    reported_at: row.createdAt.toISOString(),
    resolution: row.resolution,
    resolved_at: row.resolvedAt?.toISOString() ?? null,
  };
}
