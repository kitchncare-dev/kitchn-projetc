import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ServiceRequestAttachmentDto } from '../../requests/dto/service-request.dto.js';
import { OfferPlaceDto } from './offer.dto.js';

/** Position envoyée par l'application du technicien (au clic « je suis arrivé », puis chaque minute). */
export class PositionDto {
  @ApiProperty({ example: 48.7904 })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ example: 2.4556 })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiPropertyOptional({
    example: 15,
    description: 'Précision annoncée par l’appareil, en mètres',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  accuracy_m?: number;
}

/** Départ ou confirmation « toujours en route » (R24) : position actuelle, si elle est partagée. */
export class TravelUpdateDto {
  @ApiPropertyOptional({
    type: PositionDto,
    description:
      'Position actuelle (géolocalisation partagée) ; absente : dernière position reçue, sinon adresse de départ',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => PositionDto)
  position?: PositionDto;
}

/** Retard du technicien sur l'arrivée prévue (R24). */
export class LatenessDto {
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'Arrivée prévue : départ + trajet estimé + marge',
  })
  expected_arrival_at!: string | null;
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'En retard depuis (arrivée prévue dépassée)',
  })
  late_since!: string | null;
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      '« Êtes-vous toujours en route ? » : répondre (ou progresser) avant cette heure, sinon désistement',
  })
  reply_before!: string | null;
}

export class ArrivalDto {
  @ApiProperty({
    enum: ['NOT_ON_SITE', 'CHECKING', 'CONFIRMED'],
    description:
      'Absent du rayon, présence en cours de vérification, ou arrivée acquise',
  })
  status!: string;
  @ApiProperty({ example: 200 }) radius_m!: number;
  @ApiProperty({ example: 10 }) required_minutes!: number;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description: 'Début de la présence en cours dans le rayon',
  })
  on_site_since!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description:
      'Heure à laquelle l’arrivée sera acquise si le technicien reste dans le rayon',
  })
  confirms_at!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  arrived_at!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  confirmed_at!: string | null;
  @ApiProperty({
    nullable: true,
    enum: ['PRESENCE', 'CODE'],
    description:
      'Arrivée validée par la présence sur place (géolocalisation) ou par le code du restaurateur',
  })
  method!: string | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Distance de la dernière position à l’établissement (m)',
  })
  last_distance_m!: number | null;
}

/** Intervention planifiée pas encore démarrée : présence sur place qui permet de démarrer sans code (F16). */
export class ScheduledStartDto {
  @ApiProperty({
    enum: ['NOT_ON_SITE', 'CHECKING', 'CONFIRMED'],
    description:
      'CONFIRMED : présence suffisante, l’intervention peut démarrer sans code',
  })
  status!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  on_site_since!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  confirms_at!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  confirmed_at!: string | null;
}

export class AssignedPlaceDto extends OfferPlaceDto {
  @ApiProperty({
    description:
      'Le restaurateur a joint une photo pour trouver le lieu (lien : GET /v1/assignments/{id}/access-photo)',
  })
  has_access_photo!: boolean;
}

export class AssignedRequestDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ enum: ['URGENT', 'NORMAL', 'SCHEDULED'] }) urgency!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  scheduled_for!: string | null;
  @ApiProperty() description!: string;
  @ApiProperty({
    type: Object,
    description: 'Fiche complète de l’équipement figée à l’envoi',
  })
  equipment!: Record<string, unknown>;
  @ApiProperty({
    type: AssignedPlaceDto,
    description: 'Adresse, contact et consignes d’accès',
  })
  place!: AssignedPlaceDto;
  @ApiProperty({
    nullable: true,
    type: Number,
    example: 4200,
    description: 'Frais de déplacement payés par le client',
  })
  travel_fee_cents!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    example: 4200,
    description:
      'Ce que perçoit le technicien pour le déplacement (frais moins la commission de la plateforme)',
  })
  technician_fee_cents!: number | null;
  @ApiProperty({ example: 'EUR' }) currency!: string;
  @ApiProperty({ type: [ServiceRequestAttachmentDto] })
  attachments!: ServiceRequestAttachmentDto[];
}

export class AssignmentDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['ACTIVE', 'ENDED', 'COMPLETED'] }) status!: string;
  @ApiProperty({ format: 'uuid' }) technician_user_id!: string;
  @ApiProperty({ format: 'date-time' }) assigned_at!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  travel_started_at!: string | null;
  @ApiProperty({ type: ArrivalDto }) arrival!: ArrivalDto;
  @ApiProperty({ type: LatenessDto }) lateness!: LatenessDto;
  @ApiProperty({
    type: ScheduledStartDto,
    nullable: true,
    description:
      'Devis planifié, intervention pas encore démarrée : présence sur place ou code du restaurateur',
  })
  scheduled_start!: ScheduledStartDto | null;
  @ApiProperty({ type: AssignedRequestDto })
  service_request!: AssignedRequestDto;
  @ApiProperty({
    type: [String],
    example: [
      'start_travel',
      'send_position',
      'enter_start_code',
      'confirm_on_the_way',
      'withdraw',
    ],
    description: 'Actions du technicien affecté (vides pour ses collègues)',
  })
  allowed_actions!: string[];
}

export class AssignmentListDto {
  @ApiProperty({ type: [AssignmentDto] }) items!: AssignmentDto[];
  @ApiProperty() total!: number;
}

/** Technicien de l'équipe vers qui une mission peut être réaffectée (vue de celui qui gère l'équipe, R14). */
export class TeamTechnicianRefDto {
  @ApiProperty({ format: 'uuid' }) technician_profile_id!: string;
  @ApiProperty() first_name!: string;
  @ApiProperty() last_name!: string;
  @ApiProperty() online!: boolean;
}

/** Mission d'un technicien de l'équipe, avec qui la fait et vers qui la réaffecter. */
export class TeamAssignmentDto extends AssignmentDto {
  @ApiProperty({ type: TeamTechnicianRefDto })
  technician!: TeamTechnicianRefDto;
  @ApiProperty({
    type: [TeamTechnicianRefDto],
    description:
      'Collègues qui ont reçu cette demande sans la décliner : réaffectation possible avant le départ du technicien',
  })
  reassign_candidates!: TeamTechnicianRefDto[];
}

export class TeamAssignmentsDto {
  @ApiProperty({ type: [TeamAssignmentDto] }) items!: TeamAssignmentDto[];
}

export class ReassignAssignmentDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Profil du technicien de l’équipe qui reprend la mission',
  })
  @IsUUID()
  technician_profile_id!: string;
}
