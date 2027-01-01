import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';

export const THERMAL_CLASSES = ['HOT', 'COLD'] as const;
export const DATE_PRECISIONS = ['DAY', 'MONTH', 'YEAR'] as const;
export const PURCHASE_CONDITIONS = ['NEW', 'USED'] as const;
export const YES_NO_UNKNOWN = ['YES', 'NO', 'UNKNOWN'] as const;
export const ISSUE_FREQUENCIES = ['ONCE', 'SEVERAL', 'FREQUENT'] as const;
export type ThermalClassValue = (typeof THERMAL_CLASSES)[number];
export type DatePrecisionValue = (typeof DATE_PRECISIONS)[number];
export type YesNoUnknownValue = (typeof YES_NO_UNKNOWN)[number];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const queryBoolean = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;
/** Champ facultatif et effaçable : null est accepté tel quel (valeur effacée). */
const unlessNull = (_o: object, value: unknown) => value !== null;

/** Information lue sur une plaque signalétique (ADR 0030), telle qu'elle est écrite : « Tension », « 400 V ». */
export class PlateDetailDto {
  @ApiProperty({ minLength: 1, maxLength: 60, example: 'Tension' })
  @Transform(trim)
  @IsString()
  @Length(1, 60)
  label!: string;

  @ApiProperty({ minLength: 1, maxLength: 100, example: '400 V' })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  value!: string;
}

/**
 * Champs d'un équipement (création, modification, lot). Une machine physique = un équipement (R12).
 * Liste validée avec le propriétaire le 2026-12-02 (docs/fonctionnalites/F08-bibliotheques-equipements.md).
 */
export class EquipmentFieldsDto {
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      'Type du catalogue (suggestions) ; sinon custom_type_name (« Autre »)',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @IsUUID()
  equipment_type_id?: string | null;

  @ApiPropertyOptional({
    maxLength: 150,
    nullable: true,
    type: String,
    example: 'Fumoir',
    description: 'Type saisi librement quand il n’est pas dans le catalogue',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  custom_type_name?: string | null;

  @ApiPropertyOptional({
    enum: THERMAL_CLASSES,
    description:
      'Chaud / Froid : déduit du type du catalogue ; obligatoire pour un type personnalisé',
  })
  @IsOptional()
  @IsIn(THERMAL_CLASSES)
  thermal_class?: ThermalClassValue;

  @ApiPropertyOptional({
    maxLength: 150,
    nullable: true,
    type: String,
    example: 'Friteuse côté passe',
    description: 'Nom pour distinguer deux appareils (sinon : le type)',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  name?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Marque de la liste ; sinon custom_brand_name (« Autre »)',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @IsUUID()
  brand_id?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true, type: String })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  custom_brand_name?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true, type: String })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  model?: string | null;

  @ApiPropertyOptional({
    maxLength: 100,
    nullable: true,
    type: String,
    description: 'Numéro de série ou identifiant',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  serial_number?: string | null;

  @ApiPropertyOptional({
    example: '2023-04-01',
    nullable: true,
    type: String,
    description:
      'Date d’achat (AAAA-MM-JJ) ; avec purchase_date_precision MONTH ou YEAR, seuls le mois ou l’année comptent',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Matches(DATE, { message: 'purchase_date doit être au format AAAA-MM-JJ' })
  purchase_date?: string | null;

  @ApiPropertyOptional({ enum: DATE_PRECISIONS, default: 'DAY' })
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  purchase_date_precision?: DatePrecisionValue;

  @ApiPropertyOptional({
    enum: PURCHASE_CONDITIONS,
    nullable: true,
    description: 'Acheté neuf ou d’occasion',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @IsIn(PURCHASE_CONDITIONS)
  purchase_condition?: (typeof PURCHASE_CONDITIONS)[number] | null;

  @ApiPropertyOptional({ enum: YES_NO_UNKNOWN, default: 'UNKNOWN' })
  @IsOptional()
  @IsIn(YES_NO_UNKNOWN)
  warranty_status?: YesNoUnknownValue;

  @ApiPropertyOptional({
    example: '2027-04-01',
    nullable: true,
    type: String,
    description: 'Fin de garantie, si warranty_status = YES',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Matches(DATE, {
    message: 'warranty_end_date doit être au format AAAA-MM-JJ',
  })
  warranty_end_date?: string | null;

  @ApiPropertyOptional({
    example: 7.5,
    nullable: true,
    type: Number,
    description: 'Puissance en kW (2 décimales au plus)',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(100000)
  power_kw?: number | null;

  @ApiPropertyOptional({
    enum: YES_NO_UNKNOWN,
    default: 'UNKNOWN',
    description: 'Problèmes déjà rencontrés avec cette machine',
  })
  @IsOptional()
  @IsIn(YES_NO_UNKNOWN)
  known_issues?: YesNoUnknownValue;

  @ApiPropertyOptional({
    enum: ISSUE_FREQUENCIES,
    nullable: true,
    description: 'Si known_issues = YES',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @IsIn(ISSUE_FREQUENCIES)
  issue_frequency?: (typeof ISSUE_FREQUENCIES)[number] | null;

  @ApiPropertyOptional({
    maxLength: 1000,
    nullable: true,
    type: String,
    description: 'Pièces déjà changées, si known_issues = YES',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 1000)
  replaced_parts?: string | null;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true, type: String })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 2000)
  description?: string | null;

  @ApiPropertyOptional({
    maxLength: 200,
    nullable: true,
    type: String,
    example: 'Cuisine, à gauche de la plonge',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  location_in_establishment?: string | null;

  @ApiPropertyOptional({
    type: Object,
    example: { tank_count: 2 },
    description:
      'Caractéristiques propres au type du catalogue (codes et valeurs validés par le catalogue) ; vide pour un type personnalisé',
  })
  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: [PlateDetailDto],
    maxItems: 30,
    description:
      'Autres informations de la plaque signalétique, dans l’ordre voulu ; remplace la liste entière, vide pour l’effacer',
  })
  // Liste absente : inchangée ; null est refusé (la colonne n'en accepte pas)
  @ValidateIf((_o, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PlateDetailDto)
  plate_details?: PlateDetailDto[];
}

export class CreateEquipmentDto extends EquipmentFieldsDto {}

export class UpdateEquipmentDto extends EquipmentFieldsDto {
  @ApiProperty({
    minimum: 1,
    description:
      'Version lue : si la fiche a changé entre-temps, la modification est refusée (409)',
  })
  @IsInt()
  @Min(1)
  version!: number;
}

/** Ce qui diffère d'un appareil à l'autre dans un lot (quantité) ; le reste vient de « common ». */
export class EquipmentBatchItemDto {
  @ApiPropertyOptional({ maxLength: 150, nullable: true, type: String })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  name?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true, type: String })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  serial_number?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, example: '2024-01-15' })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Matches(DATE, { message: 'purchase_date doit être au format AAAA-MM-JJ' })
  purchase_date?: string | null;

  @ApiPropertyOptional({ enum: DATE_PRECISIONS })
  @IsOptional()
  @IsIn(DATE_PRECISIONS)
  purchase_date_precision?: DatePrecisionValue;

  @ApiPropertyOptional({ enum: PURCHASE_CONDITIONS, nullable: true })
  @IsOptional()
  @ValidateIf(unlessNull)
  @IsIn(PURCHASE_CONDITIONS)
  purchase_condition?: (typeof PURCHASE_CONDITIONS)[number] | null;

  @ApiPropertyOptional({ enum: YES_NO_UNKNOWN })
  @IsOptional()
  @IsIn(YES_NO_UNKNOWN)
  warranty_status?: YesNoUnknownValue;

  @ApiPropertyOptional({ nullable: true, type: String, example: '2026-01-15' })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Matches(DATE, {
    message: 'warranty_end_date doit être au format AAAA-MM-JJ',
  })
  warranty_end_date?: string | null;

  @ApiPropertyOptional({ maxLength: 200, nullable: true, type: String })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  location_in_establishment?: string | null;
}

export class CreateEquipmentBatchDto {
  @ApiProperty({
    type: CreateEquipmentDto,
    description: 'Champs communs à tous les appareils du lot',
  })
  @ValidateNested()
  @Type(() => CreateEquipmentDto)
  common!: CreateEquipmentDto;

  @ApiProperty({
    type: [EquipmentBatchItemDto],
    description:
      'Un élément par appareil (2 à 20) : seulement ce qui diffère (n° de série, date d’achat, garantie…)',
  })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => EquipmentBatchItemDto)
  items!: EquipmentBatchItemDto[];
}

export class MoveEquipmentDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Bibliothèque de destination, dans la même organisation (autre établissement possible)',
  })
  @IsUUID()
  library_id!: string;

  @ApiProperty({ minimum: 1, description: 'Version lue' })
  @IsInt()
  @Min(1)
  version!: number;
}

export const EQUIPMENT_SORTS = ['RECENT', 'MOST_REQUESTED'] as const;
export type EquipmentSort = (typeof EQUIPMENT_SORTS)[number];

export class EquipmentQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  establishment_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  library_id?: string;

  @ApiPropertyOptional({ enum: THERMAL_CLASSES })
  @IsOptional()
  @IsIn(THERMAL_CLASSES)
  thermal_class?: ThermalClassValue;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Catégorie du catalogue, sous-catégories comprises',
  })
  @IsOptional()
  @IsUUID()
  category_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  equipment_type_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  brand_id?: string;

  @ApiPropertyOptional({ enum: YES_NO_UNKNOWN })
  @IsOptional()
  @IsIn(YES_NO_UNKNOWN)
  warranty_status?: YesNoUnknownValue;

  @ApiPropertyOptional({
    maxLength: 100,
    description:
      'Recherche : nom, type, marque, modèle, numéro de série (sans tenir compte de la casse)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  q?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(queryBoolean)
  @IsBoolean()
  include_archived?: boolean;

  @ApiPropertyOptional({
    enum: EQUIPMENT_SORTS,
    default: 'RECENT',
    description:
      "RECENT : dernier ajouté d'abord ; MOST_REQUESTED : le plus de demandes d'intervention d'abord",
  })
  @IsOptional()
  @IsIn(EQUIPMENT_SORTS)
  sort?: EquipmentSort;
}

// ---------------------------------------------------------------------------
// Sorties
// ---------------------------------------------------------------------------

export class RefDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}

export class EquipmentTypeRefDto extends RefDto {
  @ApiProperty({ format: 'uuid' }) category_id!: string;
  @ApiProperty() category_name!: string;
}

export class EquipmentDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) organization_id!: string;
  @ApiProperty({ type: RefDto }) establishment!: RefDto;
  @ApiProperty({ type: RefDto }) library!: RefDto;
  @ApiProperty({
    description: 'Nom affiché : le nom, sinon le type',
    example: 'Friteuse côté passe',
  })
  display_name!: string;
  @ApiProperty({ nullable: true, type: String }) name!: string | null;
  @ApiProperty({ enum: THERMAL_CLASSES }) thermal_class!: string;
  @ApiProperty({ type: EquipmentTypeRefDto, nullable: true })
  equipment_type!: EquipmentTypeRefDto | null;
  @ApiProperty({ nullable: true, type: String })
  custom_type_name!: string | null;
  @ApiProperty({ type: RefDto, nullable: true }) brand!: RefDto | null;
  @ApiProperty({ nullable: true, type: String })
  custom_brand_name!: string | null;
  @ApiProperty({ nullable: true, type: String }) model!: string | null;
  @ApiProperty({ nullable: true, type: String }) serial_number!: string | null;
  @ApiProperty({ nullable: true, type: String, example: '2023-04-01' })
  purchase_date!: string | null;
  @ApiProperty({ enum: DATE_PRECISIONS, nullable: true })
  purchase_date_precision!: string | null;
  @ApiProperty({ enum: PURCHASE_CONDITIONS, nullable: true })
  purchase_condition!: string | null;
  @ApiProperty({ enum: YES_NO_UNKNOWN }) warranty_status!: string;
  @ApiProperty({ nullable: true, type: String })
  warranty_end_date!: string | null;
  @ApiProperty({
    description: 'Garantie déclarée mais aucun document de garantie joint',
  })
  warranty_document_missing!: boolean;
  @ApiProperty({ nullable: true, type: Number }) power_kw!: number | null;
  @ApiProperty({ enum: YES_NO_UNKNOWN }) known_issues!: string;
  @ApiProperty({ enum: ISSUE_FREQUENCIES, nullable: true })
  issue_frequency!: string | null;
  @ApiProperty({ nullable: true, type: String })
  replaced_parts!: string | null;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ nullable: true, type: String })
  location_in_establishment!: string | null;
  @ApiProperty({ type: Object }) attributes!: Record<string, unknown>;
  @ApiProperty({ type: [PlateDetailDto] }) plate_details!: PlateDetailDto[];
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  archived_at!: string | null;
  @ApiProperty() version!: number;
  @ApiProperty({
    type: [String],
    example: ['update', 'move', 'archive', 'add_document'],
    description:
      'Actions permises à l’utilisateur sur cet équipement (le front n’en déduit aucune lui-même)',
  })
  allowed_actions!: string[];
  @ApiProperty({ format: 'date-time' }) created_at!: string;
  @ApiProperty({ format: 'date-time' }) updated_at!: string;
}

export class PaginatedEquipmentDto {
  @ApiProperty({ type: [EquipmentDto] }) items!: EquipmentDto[];
  @ApiProperty() total!: number;
}

export class EquipmentEventDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({
    enum: [
      'CREATED',
      'UPDATED',
      'MOVED',
      'ARCHIVED',
      'RESTORED',
      'DOCUMENT_ADDED',
      'DOCUMENT_ARCHIVED',
      'HISTORY_ENTRY_ADDED',
      'HISTORY_ENTRY_WITHDRAWN',
    ],
  })
  event_type!: string;
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  actor_user_id!: string | null;
  @ApiProperty({ nullable: true, type: Object }) details!: unknown;
  @ApiProperty({ format: 'date-time' }) occurred_at!: string;
}

export class PaginatedEquipmentEventsDto {
  @ApiProperty({ type: [EquipmentEventDto] }) items!: EquipmentEventDto[];
  @ApiProperty() total!: number;
}
