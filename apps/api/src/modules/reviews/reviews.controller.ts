import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { REQUEST_READ } from '../requests/service-request.mapper.js';
import {
  CreateReviewDto,
  ReviewDto,
  ReviewStateDto,
} from './dto/review.dto.js';
import { REQUEST_REVIEW, ReviewsService } from './reviews.service.js';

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
      'Avis sur l’intervention (null s’il n’est pas donné) et action permise',
  })
  @ApiOkResponse({ type: ReviewStateDto })
  get(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<ReviewStateDto> {
    return this.reviews.forRequest(access, id);
  }

  @Post()
  @Idempotent()
  @RequireOrganizationPermission(REQUEST_REVIEW, 'service_request')
  @ApiOperation({
    summary:
      'Noter l’intervention clôturée : ponctualité, compétence (1 à 5), commentaire facultatif ; une seule fois (409)',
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
