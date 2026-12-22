import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const INTERVENTION_STATUSES = ['STARTED', 'COMPLETED'] as const;
export const PHOTO_KINDS = ['BEFORE', 'AFTER'] as const;
export const MAX_REPLACED_PARTS = 30;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const emptyToNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

// ---------------------------------------------------------------------------
// Entrées
// ---------------------------------------------------------------------------

/**
 * Démarrage : rien pour une intervention immédiate ; pour une intervention planifiée, le code du restaurateur, sauf
 * si le technicien est resté 10 minutes sur place (`scheduled_start.status` = CONFIRMED sur l'affectation).
 */
export class StartInterventionDto {
  @ApiPropertyOptional({
    example: '4821',
    description:
      'Intervention planifiée : code à 4 chiffres donné par le restaurateur (5 erreurs bloquent le code) ; facultatif après 10 minutes de présence',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^[0-9]{4}$/, { message: 'start_code doit contenir 4 chiffres' })
  start_code?: string;
}

export class ReplacedPartDto {
  @ApiProperty({ maxLength: 200, example: 'Résistance de sole 3 kW' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  label!: string;

  @ApiPropertyOptional({
    maxLength: 100,
    nullable: true,
    type: String,
    example: 'RS-3000',
    description: 'Référence du fabricant',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(100)
  reference?: string | null;

  @ApiProperty({ example: 1, description: 'Deux décimales au plus' })
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(9999)
  quantity!: number;
}

/** Compte rendu, enregistré autant de fois que voulu tant que l'intervention n'est pas terminée. */
export class SaveInterventionReportDto {
  @ApiProperty({
    maxLength: 4000,
    example: 'Résistance de sole remplacée, essai de chauffe à 250 °C correct.',
    description: 'Travaux faits',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  work_done!: string;

  @ApiProperty({ description: 'L’équipement est-il remis en service ?' })
  @IsBoolean()
  back_in_service!: boolean;

  @ApiPropertyOptional({
    maxLength: 1000,
    nullable: true,
    type: String,
    description: 'Remarque (réserves, conseil d’utilisation, suite à prévoir)',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(1000)
  remark?: string | null;

  @ApiProperty({
    type: [ReplacedPartDto],
    description: `Pièces remplacées (${MAX_REPLACED_PARTS} au plus ; prix : dans le devis)`,
  })
  @IsArray()
  @ArrayMaxSize(MAX_REPLACED_PARTS)
  @ValidateNested({ each: true })
  @Type(() => ReplacedPartDto)
  replaced_parts!: ReplacedPartDto[];
}

export class AddInterventionPhotoDto {
  @ApiProperty({ enum: PHOTO_KINDS, description: 'Avant ou après les travaux' })
  @IsIn(PHOTO_KINDS)
  kind!: (typeof PHOTO_KINDS)[number];
}

// ---------------------------------------------------------------------------
// Sorties
// ---------------------------------------------------------------------------

export class ReplacedPartOutDto {
  @ApiProperty() label!: string;
  @ApiProperty({ nullable: true, type: String }) reference!: string | null;
  @ApiProperty() quantity!: number;
}

export class InterventionPhotoDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: PHOTO_KINDS }) kind!: string;
  @ApiProperty() original_name!: string;
  @ApiProperty() mime_type!: string;
  @ApiProperty() size_bytes!: number;
  /** Média effacé à l'échéance de sa rétention (ADR 0025) : le téléchargement répond 410 `media_expired` */
  @ApiProperty() expired!: boolean;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

export class InterventionDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) service_request_id!: string;
  @ApiProperty({ format: 'uuid' }) assignment_id!: string;
  @ApiProperty({ format: 'uuid' }) quote_id!: string;
  @ApiProperty({ description: 'Version du devis en vigueur au démarrage' })
  quote_version!: number;
  @ApiProperty({
    description:
      'Démarrée au créneau choisi, avec le code du restaurateur (sinon : intervention immédiate)',
  })
  scheduled!: boolean;
  @ApiProperty({
    nullable: true,
    enum: ['IMMEDIATE', 'CODE', 'PRESENCE'],
    description:
      'Démarrage : immédiat (déjà sur place), code du restaurateur ou 10 minutes de présence (null avant 2026-12-09)',
  })
  start_method!: string | null;
  @ApiProperty({ enum: INTERVENTION_STATUSES }) status!: string;
  @ApiProperty({ format: 'date-time' }) started_at!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  completed_at!: string | null;
  @ApiProperty({ nullable: true, type: String }) work_done!: string | null;
  @ApiProperty({ nullable: true, type: Boolean })
  back_in_service!: boolean | null;
  @ApiProperty({ nullable: true, type: String }) remark!: string | null;
  @ApiProperty({ type: [ReplacedPartOutDto] })
  replaced_parts!: ReplacedPartOutDto[];
  @ApiProperty({ type: [InterventionPhotoDto] })
  photos!: InterventionPhotoDto[];
  @ApiProperty({
    type: [String],
    example: ['save_report', 'add_photo', 'complete'],
    description:
      'Technicien affecté : save_report, add_photo, remove_photo, complete',
  })
  allowed_actions!: string[];
  @ApiProperty({ format: 'date-time' }) created_at!: string;
  @ApiProperty({ format: 'date-time' }) updated_at!: string;
}

export class ClosureDto {
  @ApiProperty({ format: 'uuid' }) service_request_id!: string;
  @ApiProperty({ enum: ['COMPLETED'] }) status!: string;
  @ApiProperty({ format: 'date-time' }) closed_at!: string;
}
