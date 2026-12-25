import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsISO8601,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const QUOTE_STATUSES = [
  'SUBMITTED',
  'ACCEPTED',
  'TO_SCHEDULE',
  'SCHEDULED',
  'REFUSED',
  'EXPIRED',
  'REOPENED',
] as const;
export const LINE_KINDS = ['PART', 'LABOR', 'OTHER'] as const;
export const MAX_QUOTE_LINES = 30;
export const MAX_QUOTE_SLOTS = 5;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
/** Date et heure précises avec fuseau (2027-01-15T09:30:00+01:00 ou …Z). */
const DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const DATE_TIME_MESSAGE =
  'doit être une date et une heure précises avec fuseau (ex. 2027-01-15T09:30:00+01:00)';

// ---------------------------------------------------------------------------
// Entrées
// ---------------------------------------------------------------------------

/** Rapport rapide du technicien sur place (R05). */
export class CreateDiagnosisDto {
  @ApiProperty({ description: 'La cause du problème est-elle identifiée ?' })
  @IsBoolean()
  cause_identified!: boolean;

  @ApiProperty({
    maxLength: 4000,
    example: 'Résistance de sole hors service (circuit ouvert).',
    description: 'Constat : cause identifiée, ou ce qui a été vérifié',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  findings!: string;
}

export class QuoteLineInputDto {
  @ApiProperty({ enum: LINE_KINDS })
  @IsIn(LINE_KINDS)
  kind!: (typeof LINE_KINDS)[number];

  @ApiProperty({ maxLength: 200, example: 'Résistance de sole 3 kW' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  label!: string;

  @ApiProperty({ example: 1.5, description: 'Deux décimales au plus' })
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(9999)
  quantity!: number;

  @ApiProperty({ example: 12550, description: 'Prix unitaire HT, en centimes' })
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  unit_price_cents!: number;

  @ApiProperty({
    example: 2000,
    description:
      'Taux de TVA en points de base (2000 = 20 % ; 0 pour un technicien non assujetti)',
  })
  @IsInt()
  @Min(0)
  @Max(10_000)
  vat_rate_bp!: number;
}

export class QuoteSlotInputDto {
  @ApiProperty({ format: 'date-time', example: '2027-01-15T09:00:00+01:00' })
  @IsISO8601({ strict: true })
  @Matches(DATE_TIME, { message: `starts_at ${DATE_TIME_MESSAGE}` })
  starts_at!: string;

  @ApiProperty({ format: 'date-time', example: '2027-01-15T11:00:00+01:00' })
  @IsISO8601({ strict: true })
  @Matches(DATE_TIME, { message: `ends_at ${DATE_TIME_MESSAGE}` })
  ends_at!: string;
}

/** Créneaux proposés après coup, pour un devis à planifier envoyé sans créneau (réparation possible tout de suite). */
export class ProposeQuoteSlotsDto {
  @ApiProperty({ type: [QuoteSlotInputDto] })
  @ValidateNested({ each: true })
  @Type(() => QuoteSlotInputDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_QUOTE_SLOTS)
  slots!: QuoteSlotInputDto[];
}

/** Devis (ou nouvelle version d'un devis rouvert) : lignes et créneaux proposés pour une intervention planifiée. */
export class CreateQuoteDto {
  @ApiProperty({ type: [QuoteLineInputDto] })
  @ValidateNested({ each: true })
  @Type(() => QuoteLineInputDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_QUOTE_LINES)
  lines!: QuoteLineInputDto[];

  @ApiProperty({
    type: [QuoteSlotInputDto],
    description:
      'Créneaux proposés au restaurateur s’il choisit de planifier (R08) : au moins un, sauf réparation possible tout de suite (les créneaux sont alors proposés plus tard, si le restaurateur choisit de planifier)',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuoteSlotInputDto)
  @ArrayMaxSize(MAX_QUOTE_SLOTS)
  slots!: QuoteSlotInputDto[];

  @ApiProperty({
    description:
      'Réparation possible tout de suite (pièce et outils sur place) ; sinon seulement à planifier',
  })
  @IsBoolean()
  immediate_available!: boolean;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  note?: string;
}

export class ChooseSlotDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  slot_id!: string;
}

export class RefuseQuoteDto {
  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason?: string;
}

// ---------------------------------------------------------------------------
// Sorties
// ---------------------------------------------------------------------------

export class DiagnosisDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) service_request_id!: string;
  @ApiProperty({ format: 'uuid' }) assignment_id!: string;
  @ApiProperty() cause_identified!: boolean;
  @ApiProperty() findings!: string;
  @ApiProperty({ format: 'uuid' }) author_id!: string;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

export class QuoteLineDto {
  @ApiProperty() position!: number;
  @ApiProperty({ enum: LINE_KINDS }) kind!: string;
  @ApiProperty() label!: string;
  @ApiProperty({ example: 1.5 }) quantity!: number;
  @ApiProperty() unit_price_cents!: number;
  @ApiProperty() vat_rate_bp!: number;
  @ApiProperty({ description: 'Total HT de la ligne' }) total_cents!: number;
}

export class QuoteSlotDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'date-time' }) starts_at!: string;
  @ApiProperty({ format: 'date-time' }) ends_at!: string;
}

export class QuoteVersionDto {
  @ApiProperty() number!: number;
  @ApiProperty() immediate_available!: boolean;
  @ApiProperty({ nullable: true, type: String }) note!: string | null;
  @ApiProperty({ example: 'EUR' }) currency!: string;
  @ApiProperty({ type: [QuoteLineDto] }) lines!: QuoteLineDto[];
  @ApiProperty({ type: [QuoteSlotDto] }) slots!: QuoteSlotDto[];
  @ApiProperty({ description: 'Total HT' }) subtotal_cents!: number;
  @ApiProperty() vat_cents!: number;
  @ApiProperty({ description: 'Total TTC de la réparation' })
  total_cents!: number;
  @ApiProperty({ description: 'Frais de déplacement de la demande' })
  travel_fee_cents!: number;
  @ApiProperty({
    description:
      'Total si intervention immédiate : réparation + déplacement (R05)',
  })
  total_with_travel_fee_cents!: number;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

export class QuoteHistoryEntryDto {
  @ApiProperty({ nullable: true, enum: QUOTE_STATUSES, type: String })
  from_status!: string | null;
  @ApiProperty({ enum: QUOTE_STATUSES }) to_status!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'null : délai écoulé',
  })
  actor_user_id!: string | null;
  @ApiProperty({ nullable: true, type: String }) reason!: string | null;
  @ApiProperty({ format: 'date-time' }) occurred_at!: string;
}

export class QuoteTechnicianDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() first_name!: string;
  @ApiProperty() last_name!: string;
}

export class QuoteStartCodeDto {
  @ApiProperty({ example: '482913' }) code!: string;
  @ApiProperty({
    description:
      '5 saisies erronées : créer un nouveau code (renew-start-code)',
  })
  locked!: boolean;
}

export class CustomerSlotDto {
  @ApiProperty({ format: 'date-time' }) starts_at!: string;
  @ApiProperty({ format: 'date-time' }) ends_at!: string;
}

export class QuoteDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) service_request_id!: string;
  @ApiProperty({ format: 'uuid' }) assignment_id!: string;
  @ApiProperty({ enum: QUOTE_STATUSES }) status!: string;
  @ApiProperty({ type: QuoteTechnicianDto }) technician!: QuoteTechnicianDto;
  @ApiProperty({ type: QuoteVersionDto, description: 'Version en vigueur' })
  version!: QuoteVersionDto;
  @ApiProperty({
    type: QuoteStartCodeDto,
    nullable: true,
    description:
      'Obsolète (remplacé par GET /v1/service-requests/{id}/start-code) : restaurateur seulement, devis planifié et intervention non démarrée, code à 4 chiffres de l’affectation',
  })
  start_code!: QuoteStartCodeDto | null;
  @ApiProperty({
    format: 'date-time',
    description: 'Fin du délai de choix du restaurateur',
  })
  decision_deadline!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description:
      'À planifier : fin du délai pour choisir un créneau ou refuser',
  })
  scheduling_deadline!: string | null;
  @ApiProperty({ type: QuoteSlotDto, nullable: true })
  chosen_slot!: QuoteSlotDto | null;
  @ApiProperty({
    type: CustomerSlotDto,
    nullable: true,
    description:
      'À planifier : créneau proposé par le restaurateur, en attente de la réponse du technicien',
  })
  customer_slot!: CustomerSlotDto | null;
  @ApiProperty({
    nullable: true,
    type: Boolean,
    description:
      'Déplacement compris dans le total (intervention immédiate), ou prélevé seul (null : pas encore décidé)',
  })
  travel_fee_included!: boolean | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  decided_at!: string | null;
  @ApiProperty({ type: [QuoteHistoryEntryDto] })
  history!: QuoteHistoryEntryDto[];
  @ApiProperty({
    type: [String],
    example: ['accept', 'schedule', 'refuse'],
    description:
      'Restaurateur : accept, schedule, refuse, choose_slot, propose_slot, renew_start_code ; technicien : revise, propose_slots, accept_slot',
  })
  allowed_actions!: string[];
  @ApiProperty({ format: 'date-time' }) created_at!: string;
  @ApiProperty({ format: 'date-time' }) updated_at!: string;
}

export class QuoteSettingsInputDto {
  @ApiProperty({
    example: 15,
    description: 'Délai de choix du restaurateur après l’envoi du devis (min)',
  })
  @IsInt()
  @Min(1)
  @Max(240)
  decision_minutes!: number;

  @ApiProperty({
    example: 48,
    description:
      'Devis à planifier : délai pour choisir un créneau ou refuser (h)',
  })
  @IsInt()
  @Min(1)
  @Max(720)
  scheduling_hours!: number;
}

export class QuoteSettingsDto extends QuoteSettingsInputDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  created_by!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}
