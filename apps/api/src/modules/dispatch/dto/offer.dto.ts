import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';

export const OFFER_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'DECLINED',
  'EXPIRED',
  'TAKEN',
  'WITHDRAWN',
] as const;

export class OfferQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: OFFER_STATUSES,
    default: 'PENDING',
    description: 'Statut des propositions (par défaut : en attente de réponse)',
  })
  @IsOptional()
  @IsIn(OFFER_STATUSES)
  status?: (typeof OFFER_STATUSES)[number];
}

export class OfferPlaceDto {
  @ApiProperty() city!: string;
  @ApiProperty() postal_code!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Après acceptation seulement',
  })
  name!: string | null;
  @ApiProperty({ nullable: true, type: String }) address_line1!: string | null;
  @ApiProperty({ nullable: true, type: String }) address_line2!: string | null;
  @ApiProperty({ nullable: true, type: String }) contact_name!: string | null;
  @ApiProperty({ nullable: true, type: String }) contact_phone!: string | null;
  @ApiProperty({ nullable: true, type: String })
  access_instructions!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Type de lieu (RESTAURANT, SCHOOL_CANTEEN, COMPANY_CANTEEN, DARK_KITCHEN…), null si non renseigné',
  })
  kind!: string | null;
}

export class OfferDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: OFFER_STATUSES }) status!: string;
  @ApiProperty({ format: 'uuid' }) service_request_id!: string;
  @ApiProperty({ enum: ['URGENT', 'NORMAL', 'SCHEDULED'] }) urgency!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  scheduled_for!: string | null;
  @ApiProperty() description!: string;
  @ApiProperty({
    type: Object,
    description:
      'Équipement (copie figée à l’envoi) : type, marque, modèle… ; fiche complète après acceptation',
  })
  equipment!: Record<string, unknown>;
  @ApiProperty({
    type: OfferPlaceDto,
    description:
      'Ville et code postal ; adresse, contact et consignes d’accès après acceptation seulement',
  })
  place!: OfferPlaceDto;
  @ApiProperty({ nullable: true, type: Number }) distance_km!: number | null;
  @ApiProperty({
    example: 4200,
    description: 'Frais de déplacement payés par le client',
  })
  travel_fee_cents!: number;
  @ApiProperty({
    example: 4200,
    description:
      'Ce que perçoit le technicien pour le déplacement (frais moins la commission de la plateforme)',
  })
  technician_fee_cents!: number;
  @ApiProperty({ example: 'EUR' }) currency!: string;
  @ApiProperty({
    enum: ['A', 'B', 'C'],
    description: 'Zone du technicien : il est notifié quand la vague l’atteint',
  })
  zone!: string;
  @ApiProperty() price_increased!: boolean;
  @ApiProperty({ format: 'date-time' }) offered_at!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  responded_at!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description:
      'Proposition acceptée : affectation (fiche de mission, en cours ou terminée) ; null sinon',
  })
  assignment_id!: string | null;
  @ApiProperty({ type: [String], example: ['accept', 'decline'] })
  allowed_actions!: string[];
}

export class PaginatedOffersDto {
  @ApiProperty({ type: [OfferDto] }) items!: OfferDto[];
  @ApiProperty() total!: number;
}

/** Technicien de l'équipe à qui une demande est proposée (vue de celui qui gère l'équipe, R14). */
export class TeamOfferRecipientDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Sa proposition : l’accepter pour lui avec POST /v1/offers/{id}/accept',
  })
  offer_id!: string;
  @ApiProperty({ format: 'uuid' }) technician_profile_id!: string;
  @ApiProperty() first_name!: string;
  @ApiProperty() last_name!: string;
  @ApiProperty({
    description: 'En ligne : condition pour lui attribuer la demande',
  })
  online!: boolean;
  @ApiProperty({ nullable: true, type: Number }) distance_km!: number | null;
  @ApiProperty({
    description: 'Ce que perçoit le technicien pour le déplacement',
  })
  technician_fee_cents!: number;
}

/** Une demande proposée à l'équipe : une seule ligne, quel que soit le nombre de techniciens prévenus. */
export class TeamOfferDto {
  @ApiProperty({
    type: OfferDto,
    description:
      'La demande telle que proposée (ville seulement avant acceptation)',
  })
  offer!: OfferDto;
  @ApiProperty({ type: [TeamOfferRecipientDto] })
  recipients!: TeamOfferRecipientDto[];
}

export class TeamOffersDto {
  @ApiProperty({ type: [TeamOfferDto] }) items!: TeamOfferDto[];
}
