import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import {
  AuthenticatedOnly,
  RequirePermission,
} from '../../core/auth/permissions.decorator.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';
import {
  PaginationQueryDto,
  toPage,
} from '../../core/pagination/pagination.js';
import { ASSIGNMENT_READ } from '../dispatch/assignments.controller.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { REQUEST_READ } from '../requests/service-request.mapper.js';
import {
  AdminReviewReportDto,
  AdminReviewReportsQueryDto,
  AssignmentReviewDto,
  CreateReviewDto,
  PaginatedAdminReviewReportsDto,
  PaginatedReceivedReviewsDto,
  ReceivedReviewDto,
  ReportReviewDto,
  ResolveReviewReportDto,
  ReviewDto,
  ReviewableRequestsDto,
  ReviewStateDto,
} from './dto/review.dto.js';
import { REQUEST_REVIEW, ReviewsService } from './reviews.service.js';

export const REVIEW_MODERATE = 'admin:review.moderate';

/** Demandes de l'organisation que l'utilisateur peut encore noter (bouton « Noter » de la liste R01). */
@ApiTags('demandes d’intervention')
@ApiBearerAuth()
@Controller('v1/organizations/:id/reviewable-requests')
export class ReviewableRequestsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @RequireOrganizationPermission(REQUEST_READ)
  @ApiOperation({
    summary:
      'Demandes terminées que l’utilisateur a créées et peut encore noter (délai le plus proche d’abord)',
  })
  @ApiOkResponse({ type: ReviewableRequestsDto })
  async list(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
  ): Promise<ReviewableRequestsDto> {
    return { items: await this.reviews.reviewable(access, auth.userId) };
  }
}

/** Avis du restaurateur sur l'intervention clôturée d'une demande (F23). */
@ApiTags('demandes d’intervention')
@ApiBearerAuth()
@Controller('v1/service-requests/:id/review')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({
    summary:
      'Avis sur l’intervention (null s’il n’est pas donné), fin du délai et action permise',
  })
  @ApiOkResponse({ type: ReviewStateDto })
  get(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<ReviewStateDto> {
    return this.reviews.forRequest(access, id, auth.userId);
  }

  @Post()
  @Idempotent()
  @RequireOrganizationPermission(REQUEST_REVIEW, 'service_request')
  @ApiOperation({
    summary:
      'Noter l’intervention clôturée (créateur de la demande, dans la semaine) : ponctualité, compétence (1 à 5), commentaire facultatif ; une seule fois',
  })
  @ApiCreatedResponse({ type: ReviewDto })
  create(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: CreateReviewDto,
  ): Promise<ReviewDto> {
    return this.reviews.create(id, auth.userId, body);
  }
}

/** Avis reçus par le technicien (F23) : détail par mission, liste et signalement. */
@ApiTags('techniciens : avis')
@ApiBearerAuth()
@Controller('v1')
export class TechnicianReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get('assignments/:id/review')
  @RequireOrganizationPermission(ASSIGNMENT_READ, 'assignment')
  @ApiOperation({
    summary: 'Avis du client sur la mission (null s’il n’est pas donné)',
  })
  @ApiOkResponse({ type: AssignmentReviewDto })
  async get(@Param('id', UUID_PARAM) id: string): Promise<AssignmentReviewDto> {
    return { review: await this.reviews.forAssignment(id) };
  }

  @Post('assignments/:id/review/report')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(ASSIGNMENT_READ, 'assignment')
  @ApiOperation({
    summary:
      'Signaler l’avis (injure) : une seule fois, traité par l’administration',
  })
  @ApiOkResponse({ type: ReceivedReviewDto })
  report(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: ReportReviewDto,
  ): Promise<ReceivedReviewDto> {
    return this.reviews.report(id, auth.userId, body.reason);
  }

  @Get('me/reviews')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Avis reçus par le technicien connecté, les plus récents d’abord, avec ses moyennes',
  })
  @ApiOkResponse({ type: PaginatedReceivedReviewsDto })
  received(
    @CurrentAuth() auth: AuthContext,
    @Query() query: PaginationQueryDto,
  ): Promise<PaginatedReceivedReviewsDto> {
    return this.reviews.received(auth.userId, toPage(query));
  }
}

/** Signalements d'avis traités par l'administration (F23). */
@ApiTags('administration')
@ApiBearerAuth()
@Controller('v1/admin/review-reports')
export class AdminReviewReportsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @RequirePermission(REVIEW_MODERATE)
  @ApiOperation({
    summary: 'Signalements d’avis en attente (par défaut) ou traités',
  })
  @ApiOkResponse({ type: PaginatedAdminReviewReportsDto })
  list(
    @Query() query: AdminReviewReportsQueryDto,
  ): Promise<PaginatedAdminReviewReportsDto> {
    return this.reviews.reports(query.status ?? 'OPEN', toPage(query));
  }

  @Post(':reportId/resolve')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(REVIEW_MODERATE)
  @ApiOperation({
    summary:
      'Traiter un signalement : conserver l’avis ou masquer son commentaire (audité)',
  })
  @ApiOkResponse({ type: AdminReviewReportDto })
  resolve(
    @CurrentAuth() auth: AuthContext,
    @Param('reportId', UUID_PARAM) reportId: string,
    @Body() body: ResolveReviewReportDto,
  ): Promise<AdminReviewReportDto> {
    return this.reviews.resolve(reportId, body.resolution, auth.userId);
  }
}
