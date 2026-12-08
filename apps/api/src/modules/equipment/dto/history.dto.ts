import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';
import { DATE_PRECISIONS, type DatePrecisionValue } from './equipment.dto.js';

export const HISTORY_SOURCES = ['DECLARED', 'VERIFIED'] as const;
export const HISTORY_ENTRY_KINDS = [
  'BREAKDOWN',
  'REPAIR',
  'MAINTENANCE',
  'PART_REPLACEMENT',
  'OTHER',
] as const;
export type HistoryEntryKindValue = (typeof HISTORY_ENTRY_KINDS)[number];

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const queryBoolean = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

/** Déclaration d'un événement passé par le restaurateur (source DECLARED). */
export class DeclareHistoryEntryDto {
  @ApiProperty({
    enum: HISTORY_ENTRY_KINDS,
    description:
      'BREAKDOWN (panne), REPAIR (réparation), MAINTENANCE (entretien), PART_REPLACEMENT (remplacement de pièce), OTHER',
  })
  @IsIn(HISTORY_ENTRY_KINDS)
  kind!: HistoryEntryKindValue;

  @ApiPropertyOptional({
    example: '2024-03-01',
    description:
      'Date (AAAA-MM-JJ), éventuellement approximative avec occurred_on_precision ; absente si inconnue',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'occurred_on doit être au format AAAA-MM-JJ',
  })
  occurred_on?: string;

  @ApiPropertyOptional({ enum: DATE_PRECISIONS, default: 'DAY' })
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  occurred_on_precision?: DatePrecisionValue;

  @ApiProperty({
    maxLength: 2000,
    example: 'Ne chauffait plus, thermostat remplacé par le dépanneur',
  })
  @Transform(trim)
  @IsString()
  @Length(1, 2000)
  description!: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    example: 'Thermostat, joint de porte',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 1000)
  replaced_parts?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Document déjà joint à l’équipement (facture de réparation…), à rattacher à cette entrée',
  })
  @IsOptional()
  @IsUUID()
  document_id?: string;
}

export class WithdrawHistoryEntryDto {
  @ApiProperty({
    maxLength: 500,
    example: 'Saisie en double',
    description: 'Motif du retrait (conservé)',
  })
  @Transform(trim)
  @IsString()
  @Length(1, 500)
  reason!: string;
}

export class HistoryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: HISTORY_SOURCES })
  @IsOptional()
  @IsIn(HISTORY_SOURCES)
  source?: (typeof HISTORY_SOURCES)[number];

  @ApiPropertyOptional({ enum: HISTORY_ENTRY_KINDS })
  @IsOptional()
  @IsIn(HISTORY_ENTRY_KINDS)
  kind?: HistoryEntryKindValue;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(queryBoolean)
  @IsBoolean()
  include_withdrawn?: boolean;
}

export class HistoryDocumentRefDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() kind!: string;
  @ApiProperty({ nullable: true, type: String }) title!: string | null;
  @ApiProperty() original_name!: string;
}

export class HistoryEntryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) equipment_id!: string;
  @ApiProperty({
    enum: HISTORY_SOURCES,
    description:
      'DECLARED : déclaré par le restaurateur ; VERIFIED : constaté par une intervention de la plateforme',
  })
  source!: string;
  @ApiProperty({ enum: HISTORY_ENTRY_KINDS }) kind!: string;
  @ApiProperty({ nullable: true, type: String, example: '2024-03-01' })
  occurred_on!: string | null;
  @ApiProperty({ enum: DATE_PRECISIONS, nullable: true })
  occurred_on_precision!: string | null;
  @ApiProperty() description!: string;
  @ApiProperty({ nullable: true, type: String }) replaced_parts!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'Intervention qui a constaté l’entrée (source VERIFIED, F16)',
  })
  intervention_id!: string | null;
  @ApiProperty({ type: HistoryDocumentRefDto, nullable: true })
  document!: HistoryDocumentRefDto | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  withdrawn_at!: string | null;
  @ApiProperty({ nullable: true, type: String })
  withdrawal_reason!: string | null;
  @ApiProperty({ format: 'uuid' }) created_by!: string;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
  @ApiProperty({ type: [String], example: ['withdraw'] })
  allowed_actions!: string[];
}

export class PaginatedHistoryDto {
  @ApiProperty({ type: [HistoryEntryDto] }) items!: HistoryEntryDto[];
  @ApiProperty() total!: number;
}
