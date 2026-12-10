import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { Prisma } from '../../generated/prisma/client.js';
import { AssignmentsService } from '../dispatch/assignments.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import type {
  CreateReviewDto,
  ReviewDto,
  ReviewStateDto,
} from './dto/review.dto.js';
import { normalizeComment, reviewActions } from './review-rules.js';

export const REQUEST_REVIEW = 'request.review';

const REVIEW_SELECT = {
  id: true,
  punctualityRating: true,
  competenceRating: true,
  comment: true,
  createdAt: true,
  author: { select: { firstName: true } },
} satisfies Prisma.ServiceRequestReviewSelect;
type ReviewRow = Prisma.ServiceRequestReviewGetPayload<{
  select: typeof REVIEW_SELECT;
}>;

const NOT_COMPLETED = () =>
  new ApiException(
    HttpStatus.CONFLICT,
    'L’intervention n’est pas clôturée : vous pourrez la noter une fois terminée',
    'request_not_completed',
  );
const ALREADY_REVIEWED = () =>
  new ApiException(
    HttpStatus.CONFLICT,
    'Cette intervention a déjà été notée',
    'review_already_given',
  );

/**
 * Avis du restaurateur sur une intervention clôturée (F23) : ponctualité et efficacité/compétence (1 à 5 étoiles),
 * commentaire facultatif. Un avis par demande, jamais modifié. Seul module qui écrit dans service_request_reviews.
 */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignments: AssignmentsService,
  ) {}

  /** Avis de la demande (null s'il n'est pas donné) et action permise à l'utilisateur. */
  async forRequest(
    access: OrganizationAccess,
    serviceRequestId: string,
  ): Promise<ReviewStateDto> {
    const [completed, row] = await Promise.all([
      this.assignments.completedForRequest(serviceRequestId),
      this.prisma.client.serviceRequestReview.findUnique({
        where: { serviceRequestId },
        select: REVIEW_SELECT,
      }),
    ]);
    return {
      review: row ? toDto(row) : null,
      allowed_actions: reviewActions(
        Boolean(completed),
        Boolean(row),
        access.permissions.has(REQUEST_REVIEW),
      ),
    };
  }

  /** Note l'intervention clôturée de la demande ; 409 avant la clôture ou si elle est déjà notée. */
  async create(
    serviceRequestId: string,
    userId: string,
    input: CreateReviewDto,
  ): Promise<ReviewDto> {
    const assignment =
      await this.assignments.completedForRequest(serviceRequestId);
    if (!assignment) throw NOT_COMPLETED();
    try {
      const row = await this.prisma.client.serviceRequestReview.create({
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
        select: REVIEW_SELECT,
      });
      return toDto(row);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw ALREADY_REVIEWED();
      throw error;
    }
  }
}

function toDto(row: ReviewRow): ReviewDto {
  return {
    id: row.id,
    punctuality_rating: row.punctualityRating,
    competence_rating: row.competenceRating,
    comment: row.comment,
    author_first_name: row.author.firstName,
    created_at: row.createdAt.toISOString(),
  };
}
