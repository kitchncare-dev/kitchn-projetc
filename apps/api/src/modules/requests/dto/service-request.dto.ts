import { MEDIA_STATUSES } from '../../files/dto/video.dto.js';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';

export const URGENCIES = ['URGENT', 'NORMAL', 'SCHEDULED'] as const;
export const REQUEST_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'ASSIGNED',
  'NO_TECHNICIAN',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const;
export type UrgencyValue = (typeof URGENCIES)[number];
export type RequestStatusValue = (typeof REQUEST_STATUSES)[number];

/** Date et heure précises avec fuseau (2027-01-15T09:30:00+01:00 ou …Z) : une date seule est refusée. */
const DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const DATE_TIME_MESSAGE =
  'doit être une date et une heure précises avec fuseau (ex. 2027-01-15T09:30:00+01:00)';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
/** Champ facultatif et effaçable : null est accepté tel quel (valeur effacée). */
const unlessNull = (_o: object, value: unknown) => value !== null;

// ---------------------------------------------------------------------------
// Entrées
// ---------------------------------------------------------------------------

export class CreateServiceRequestDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Équipement concerné (exactement un), rangé dans cet établissement',
  })
  @IsUUID()
  equipment_id!: string;

  @ApiProperty({
    enum: URGENCIES,
    description:
      'URGENT, NORMAL, ou SCHEDULED (planifiée : scheduled_for obligatoire)',
  })
  @IsIn(URGENCIES)
  urgency!: UrgencyValue;

  @ApiPropertyOptional({
    example: '2027-01-15T09:30:00+01:00',
    description:
      'Date et heure souhaitées, dans le futur : seulement pour une demande planifiée',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(DATE_TIME, { message: `scheduled_for ${DATE_TIME_MESSAGE}` })
  scheduled_for?: string;

  @ApiProperty({
    minLength: 1,
    maxLength: 4000,
    example: 'La chambre froide ne descend plus sous 8 °C depuis ce matin.',
  })
  @Transform(trim)
  @IsString()
  @Length(1, 4000)
  description!: string;
}

/** Modification d'un brouillon : champs fournis seulement. scheduled_for: null efface la date. */
export class UpdateServiceRequestDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  equipment_id?: string;

  @ApiPropertyOptional({ enum: URGENCIES })
  @IsOptional()
  @IsIn(URGENCIES)
  urgency?: UrgencyValue;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '2027-01-15T09:30:00+01:00',
  })
  @ValidateIf(unlessNull)
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(DATE_TIME, { message: `scheduled_for ${DATE_TIME_MESSAGE}` })
  scheduled_for?: string | null;

  @ApiPropertyOptional({ minLength: 1, maxLength: 4000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 4000)
  description?: string;
}

export class CancelServiceRequestDto {
  @ApiPropertyOptional({
    maxLength: 1000,
    example: 'Panne résolue par un redémarrage',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 1000)
  reason?: string;
}

/** Grandes étapes de la liste R01 : en cours (recherche, technicien trouvé, sur place, sans technicien), clôturées. */
export const REQUEST_PHASES = ['ACTIVE', 'CLOSED'] as const;
export type RequestPhaseValue = (typeof REQUEST_PHASES)[number];
export const PHASE_STATUSES: Record<RequestPhaseValue, RequestStatusValue[]> = {
  ACTIVE: ['SUBMITTED', 'ASSIGNED', 'IN_PROGRESS', 'NO_TECHNICIAN'],
  CLOSED: ['COMPLETED', 'CANCELLED'],
};

export class ServiceRequestQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: REQUEST_PHASES,
    description:
      'ACTIVE : en cours (SUBMITTED, ASSIGNED, IN_PROGRESS, NO_TECHNICIAN), de la plus récente à la plus ancienne ; CLOSED : terminées ou annulées, de la dernière clôturée à la plus ancienne. Combinable avec status.',
  })
  @IsOptional()
  @IsIn(REQUEST_PHASES)
  phase?: RequestPhaseValue;

  @ApiPropertyOptional({ enum: REQUEST_STATUSES })
  @IsOptional()
  @IsIn(REQUEST_STATUSES)
  status?: RequestStatusValue;

  @ApiPropertyOptional({ enum: URGENCIES })
  @IsOptional()
  @IsIn(URGENCIES)
  urgency?: UrgencyValue;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  establishment_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  equipment_id?: string;

  @ApiPropertyOptional({
    example: '2027-01-01T00:00:00+01:00',
    description: 'Créées à partir de cet instant (inclus)',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  created_from?: string;

  @ApiPropertyOptional({
    example: '2027-02-01T00:00:00+01:00',
    description: 'Créées avant cet instant (exclu)',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  created_to?: string;
}

// ---------------------------------------------------------------------------
// Sorties
// ---------------------------------------------------------------------------

export class RequestRefDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}

export class RequestEquipmentRefDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ description: 'Nom affiché : le nom, sinon le type' })
  display_name!: string;
  @ApiProperty({ enum: ['HOT', 'COLD'] }) thermal_class!: string;
}

export class RequestUserRefDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() first_name!: string;
  @ApiProperty() last_name!: string;
}

export class ServiceRequestSummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) organization_id!: string;
  @ApiProperty({ type: RequestRefDto }) establishment!: RequestRefDto;
  @ApiProperty({ type: RequestEquipmentRefDto })
  equipment!: RequestEquipmentRefDto;
  @ApiProperty({ enum: URGENCIES }) urgency!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  scheduled_for!: string | null;
  @ApiProperty() description!: string;
  @ApiProperty({ enum: REQUEST_STATUSES }) status!: string;
  @ApiProperty({ type: RequestUserRefDto }) created_by!: RequestUserRefDto;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  submitted_at!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  cancelled_at!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description:
      'Clôture (terminée ou annulée) ; null tant que la demande est ouverte',
  })
  closed_at!: string | null;
  @ApiProperty({
    type: [String],
    example: ['update', 'add_attachment', 'submit', 'cancel'],
    description:
      'Actions permises à l’utilisateur sur cette demande (le front n’en déduit aucune lui-même)',
  })
  allowed_actions!: string[];
  @ApiProperty({ format: 'date-time' }) created_at!: string;
  @ApiProperty({ format: 'date-time' }) updated_at!: string;
}

export class PaginatedServiceRequestsDto {
  @ApiProperty({ type: [ServiceRequestSummaryDto] })
  items!: ServiceRequestSummaryDto[];
  @ApiProperty() total!: number;
}

export class ServiceRequestAttachmentDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() original_name!: string;
  @ApiProperty() mime_type!: string;
  @ApiProperty() size_bytes!: number;
  /** Média effacé à l'échéance de sa rétention (ADR 0025) : le téléchargement répond 410 `media_expired` */
  @ApiProperty() expired!: boolean;
  /** État du média (ADR 0026) : une vidéo passe par PENDING et PROCESSING avant READY, ou FAILED */
  @ApiProperty({ enum: MEDIA_STATUSES })
  status!: (typeof MEDIA_STATUSES)[number];
  /** Durée d'une vidéo convertie, en millisecondes */
  @ApiProperty({ nullable: true, type: Number }) duration_ms!: number | null;
  /** Image d'aperçu disponible (`download?variant=poster`) */
  @ApiProperty() has_poster!: boolean;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

export class PriceIncreaseDto {
  @ApiProperty({ enum: ['PROPOSED', 'ACCEPTED', 'DECLINED'] }) status!: string;
  @ApiProperty({ example: 15 }) percent!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Frais après la hausse (proposée : montant qui sera appliqué)',
  })
  new_travel_fee_cents!: number | null;
}

export class AssignmentSummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'date-time' }) assigned_at!: string;
  @ApiProperty({ type: RequestUserRefDto }) technician!: RequestUserRefDto;
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'Le technicien a indiqué partir vers l’établissement',
  })
  travel_started_at!: string | null;
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'Arrivée sur place acquise (R05 : présence de 10 min à 200 m au plus) ; le déplacement est dû (R01)',
  })
  arrived_at!: string | null;
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'R24 : arrivée prévue (départ + trajet estimé + marge), recalculée si le technicien progresse',
  })
  expected_arrival_at!: string | null;
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description:
      'R24 : technicien en retard depuis (arrivée prévue dépassée) ; annulation sans frais possible',
  })
  late_since!: string | null;
}

export class DispatchProgressDto {
  @ApiProperty({ description: 'Numéro de la vague en cours' }) round!: number;
  @ApiProperty({ enum: ['A', 'B', 'C'] }) zone!: string;
  @ApiProperty() price_increased!: boolean;
  @ApiProperty({
    format: 'date-time',
    description: 'Début de la vague en cours (barre de progression)',
  })
  round_started_at!: string;
  @ApiProperty({ format: 'date-time' }) round_ends_at!: string;
}

export class ServiceRequestDto extends ServiceRequestSummaryDto {
  @ApiProperty({ type: [ServiceRequestAttachmentDto] })
  attachments!: ServiceRequestAttachmentDto[];
  @ApiProperty({
    type: Object,
    nullable: true,
    description: 'Fiche de l’équipement figée à l’envoi (null en brouillon)',
  })
  equipment_snapshot!: Record<string, unknown> | null;
  @ApiProperty({
    type: Object,
    nullable: true,
    description:
      'Adresse, contact et consignes d’accès de l’établissement figés à l’envoi (null en brouillon)',
  })
  establishment_snapshot!: Record<string, unknown> | null;
  @ApiProperty({ type: RequestUserRefDto, nullable: true })
  cancelled_by!: RequestUserRefDto | null;
  @ApiProperty({ nullable: true, type: String })
  cancel_reason!: string | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    example: 4200,
    description:
      'Frais de déplacement figés à l’envoi, en centimes (null en brouillon)',
  })
  travel_fee_cents!: number | null;
  @ApiProperty({ nullable: true, type: String, example: 'EUR' })
  currency!: string | null;
  @ApiProperty({
    type: Object,
    nullable: true,
    description:
      'Détail du calcul figé à l’envoi : version du barème, zone, coefficients, bornes',
  })
  pricing_snapshot!: Record<string, unknown> | null;
  @ApiProperty({
    type: PriceIncreaseDto,
    nullable: true,
    description:
      'Relance plus chère (demande urgente sans technicien après deux vagues)',
  })
  price_increase!: PriceIncreaseDto | null;
  @ApiProperty({ type: AssignmentSummaryDto, nullable: true })
  assignment!: AssignmentSummaryDto | null;
  @ApiProperty({
    type: DispatchProgressDto,
    nullable: true,
    description: 'Recherche en cours (vague ouverte)',
  })
  dispatch!: DispatchProgressDto | null;
}

export class StatusHistoryEntryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: REQUEST_STATUSES, nullable: true, type: String })
  from_status!: string | null;
  @ApiProperty({ enum: REQUEST_STATUSES }) to_status!: string;
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  actor_user_id!: string | null;
  @ApiProperty({ nullable: true, type: String }) reason!: string | null;
  @ApiProperty({ format: 'date-time' }) occurred_at!: string;
}

export class RequestDownloadLinkDto {
  @ApiProperty({
    description: 'Lien temporaire de lecture (5 minutes)',
  })
  url!: string;
  @ApiProperty({ format: 'date-time' }) expires_at!: string;
}
