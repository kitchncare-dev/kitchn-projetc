import { ApiProperty } from '@nestjs/swagger';

/** Lieu de départ du technicien : ville et code postal seulement (jamais l'adresse ni la position). */
export class TechnicianDepartureDto {
  @ApiProperty() city!: string;
  @ApiProperty() postal_code!: string;
}

/** Moyennes des avis reçus, tous clients confondus. */
export class TechnicianRatingsDto {
  @ApiProperty() count!: number;
  @ApiProperty({ nullable: true, type: Number, example: 4.6 })
  punctuality_average!: number | null;
  @ApiProperty({ nullable: true, type: Number, example: 4.8 })
  competence_average!: number | null;
}

/** Avis reçu par le technicien, sans l'auteur ni son organisation. */
export class TechnicianPublicReviewDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ minimum: 1, maximum: 5 }) punctuality_rating!: number;
  @ApiProperty({ minimum: 1, maximum: 5 }) competence_rating!: number;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Commentaire (null s’il n’y en a pas ou s’il a été masqué)',
  })
  comment!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

/** Résumé d'un technicien qui a servi l'organisation (liste des favoris). */
export class ClientTechnicianSummaryDto {
  @ApiProperty({ format: 'uuid' }) technician_profile_id!: string;
  @ApiProperty() first_name!: string;
  @ApiProperty() last_name!: string;
  @ApiProperty({
    description:
      'Photo de profil déposée (lien : GET /v1/technician-profiles/{id}/photo)',
  })
  has_photo!: boolean;
  @ApiProperty({ type: TechnicianDepartureDto, nullable: true })
  departure!: TechnicianDepartureDto | null;
  @ApiProperty({ type: TechnicianRatingsDto }) ratings!: TechnicianRatingsDto;
}

/** Fiche du technicien d'une demande, vue par le restaurateur (demi-page de R03). */
export class ClientTechnicianCardDto extends ClientTechnicianSummaryDto {
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Distance à vol d’oiseau entre le lieu de départ et l’établissement, en kilomètres (une décimale)',
    example: 12.4,
  })
  distance_km!: number | null;
  @ApiProperty({
    type: [TechnicianPublicReviewDto],
    description: '20 derniers avis',
  })
  reviews!: TechnicianPublicReviewDto[];
  @ApiProperty({
    description: 'Technicien favori de l’organisation de la demande',
  })
  is_favorite!: boolean;
  @ApiProperty({
    type: [String],
    example: ['add_favorite'],
    description:
      'add_favorite ou remove_favorite, selon la permission technician.favorite',
  })
  allowed_actions!: string[];
}

export class FavoriteTechnicianDto extends ClientTechnicianSummaryDto {
  @ApiProperty({ format: 'date-time' }) added_at!: string;
}

export class FavoriteTechniciansDto {
  @ApiProperty({ type: [FavoriteTechnicianDto] })
  items!: FavoriteTechnicianDto[];
}

export class TechnicianPhotoLinkDto {
  @ApiProperty() url!: string;
  @ApiProperty({ format: 'date-time' }) expires_at!: string;
}
