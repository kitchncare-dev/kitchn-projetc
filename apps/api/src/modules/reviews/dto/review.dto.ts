import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';
import {
  MAX_RATING,
  MAX_REVIEW_COMMENT_LENGTH,
  MIN_RATING,
} from '../review-rules.js';

/** Avis du restaurateur sur l'intervention clôturée : deux notes de 1 à 5 et un commentaire facultatif. */
export class CreateReviewDto {
  @ApiProperty({ minimum: MIN_RATING, maximum: MAX_RATING, example: 5 })
  @IsInt()
  @Min(MIN_RATING)
  @Max(MAX_RATING)
  punctuality_rating!: number;

  @ApiProperty({
    minimum: MIN_RATING,
    maximum: MAX_RATING,
    example: 4,
    description: 'Efficacité et compétence',
  })
  @IsInt()
  @Min(MIN_RATING)
  @Max(MAX_RATING)
  competence_rating!: number;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: MAX_REVIEW_COMMENT_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_REVIEW_COMMENT_LENGTH)
  comment?: string | null;
}

export class ReviewDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ minimum: MIN_RATING, maximum: MAX_RATING })
  punctuality_rating!: number;
  @ApiProperty({ minimum: MIN_RATING, maximum: MAX_RATING })
  competence_rating!: number;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Null si absent ou masqué par l’administration',
  })
  comment!: string | null;
  @ApiProperty({
    description: 'Commentaire masqué par l’administration après un signalement',
  })
  comment_hidden!: boolean;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Prénom de l’auteur (vu par le restaurateur seulement)',
  })
  author_first_name!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

/** Demande que l'utilisateur peut encore noter (liste des demandes clôturées, bouton « Noter »). */
export class ReviewableRequestDto {
  @ApiProperty({ format: 'uuid' }) service_request_id!: string;
  @ApiProperty({
    format: 'date-time',
    description: 'Fin du délai pour noter (une semaine après la clôture)',
  })
  deadline!: string;
}

export class ReviewableRequestsDto {
  @ApiProperty({ type: [ReviewableRequestDto] }) items!: ReviewableRequestDto[];
}

/** Avis de la demande (null s'il n'est pas encore donné) et action permise, vu par le restaurateur. */
export class ReviewStateDto {
  @ApiProperty({ type: ReviewDto, nullable: true }) review!: ReviewDto | null;
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'Fin du délai pour noter (7 jours après la clôture)',
  })
  deadline!: string | null;
  @ApiProperty({
    type: [String],
    example: ['review'],
    description:
      '« review » : l’utilisateur (créateur de la demande) peut encore noter',
  })
  allowed_actions!: string[];
}

/** Signalement d'un avis, vu par le technicien. */
export class ReviewReportStateDto {
  @ApiProperty({ format: 'date-time' }) created_at!: string;
  @ApiProperty({
    enum: ['KEPT', 'COMMENT_HIDDEN'],
    nullable: true,
    type: String,
    description:
      'Décision de l’administration ; null tant qu’il est en attente',
  })
  resolution!: 'KEPT' | 'COMMENT_HIDDEN' | null;
}

/** Avis reçu par le technicien (détail), avec son éventuel signalement. */
export class ReceivedReviewDto extends ReviewDto {
  @ApiProperty({ format: 'uuid' }) assignment_id!: string;
  @ApiProperty({ type: ReviewReportStateDto, nullable: true })
  report!: ReviewReportStateDto | null;
  @ApiProperty({
    type: [String],
    example: ['report'],
    description: '« report » : signaler l’avis (injure), une seule fois',
  })
  allowed_actions!: string[];
}

export class AssignmentReviewDto {
  @ApiProperty({ type: ReceivedReviewDto, nullable: true })
  review!: ReceivedReviewDto | null;
}

export class PaginatedReceivedReviewsDto {
  @ApiProperty({ type: [ReceivedReviewDto] }) items!: ReceivedReviewDto[];
  @ApiProperty() total!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Moyenne de ponctualité (sur tous les avis)',
  })
  punctuality_average!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Moyenne d’efficacité et compétence',
  })
  competence_average!: number | null;
}

export class ReportReviewDto {
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: MAX_REVIEW_COMMENT_LENGTH,
    description: 'Motif facultatif',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_REVIEW_COMMENT_LENGTH)
  reason?: string | null;
}

// ------------------------------------------------------------------ administration

export class AdminReviewReportsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ['OPEN', 'RESOLVED'],
    default: 'OPEN',
    description: 'En attente (par défaut) ou traités',
  })
  @IsOptional()
  @IsIn(['OPEN', 'RESOLVED'])
  status?: 'OPEN' | 'RESOLVED';
}

export class AdminReviewReportDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) review_id!: string;
  @ApiProperty({ format: 'uuid' }) technician_organization_id!: string;
  @ApiProperty({ format: 'uuid' }) technician_user_id!: string;
  @ApiProperty() punctuality_rating!: number;
  @ApiProperty() competence_rating!: number;
  @ApiProperty({ nullable: true, type: String }) comment!: string | null;
  @ApiProperty() comment_hidden!: boolean;
  @ApiProperty({ nullable: true, type: String }) reason!: string | null;
  @ApiProperty({ format: 'date-time' }) reviewed_at!: string;
  @ApiProperty({ format: 'date-time' }) reported_at!: string;
  @ApiProperty({
    enum: ['KEPT', 'COMMENT_HIDDEN'],
    nullable: true,
    type: String,
  })
  resolution!: 'KEPT' | 'COMMENT_HIDDEN' | null;
  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  resolved_at!: string | null;
}

export class PaginatedAdminReviewReportsDto {
  @ApiProperty({ type: [AdminReviewReportDto] }) items!: AdminReviewReportDto[];
  @ApiProperty() total!: number;
}

export class ResolveReviewReportDto {
  @ApiProperty({
    enum: ['KEPT', 'COMMENT_HIDDEN'],
    description:
      'KEPT : avis conservé ; COMMENT_HIDDEN : commentaire masqué (les notes restent)',
  })
  @IsIn(['KEPT', 'COMMENT_HIDDEN'])
  resolution!: 'KEPT' | 'COMMENT_HIDDEN';
}
