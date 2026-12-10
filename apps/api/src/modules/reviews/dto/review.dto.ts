import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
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
  @ApiProperty({ nullable: true, type: String }) comment!: string | null;
  @ApiProperty({ description: 'Prénom de l’auteur de l’avis' })
  author_first_name!: string;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

/** Avis de la demande (null s'il n'est pas encore donné) et action permise. */
export class ReviewStateDto {
  @ApiProperty({ type: ReviewDto, nullable: true }) review!: ReviewDto | null;
  @ApiProperty({
    type: [String],
    example: ['review'],
    description: '« review » : l’utilisateur peut noter l’intervention',
  })
  allowed_actions!: string[];
}
