import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
/** Chaîne vide → null : un champ facultatif vidé efface la valeur. */
const trimOrNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

export const SPARE_PART_CONDITIONS = ['NEW', 'USED'] as const;
export type SparePartConditionCode = (typeof SPARE_PART_CONDITIONS)[number];

/** Pièce proposée par le service technique d'un CHR (F31). */
export class CreateSparePartDto {
  @ApiProperty({ maxLength: 200, example: 'Thermostat de four mixte' })
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  name!: string;

  @ApiPropertyOptional({
    maxLength: 100,
    nullable: true,
    type: String,
    example: 'TH-5520',
    description: 'Référence du fabricant',
  })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(100)
  reference?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true, type: String })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(100)
  brand?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Type d’équipement du catalogue auquel la pièce se rapporte',
  })
  @IsOptional()
  @IsUUID()
  equipment_type_id?: string | null;

  @ApiProperty({ enum: SPARE_PART_CONDITIONS })
  @IsIn(SPARE_PART_CONDITIONS)
  condition!: SparePartConditionCode;

  @ApiProperty({ minimum: 1, maximum: 100000, example: 2 })
  @IsInt()
  @Min(1)
  @Max(100000)
  quantity!: number;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    minimum: 0,
    description: 'Prix indicatif en centimes (paiement hors plateforme)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000000)
  price_cents?: number | null;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true, type: String })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiProperty({
    maxLength: 200,
    description: 'Lieu de retrait, donné seulement avec les coordonnées',
  })
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  address_line1!: string;

  @ApiProperty({ example: '78000' })
  @Transform(trim)
  @Matches(/^\d{5}$/, { message: 'Code postal : 5 chiffres' })
  postal_code!: string;

  @ApiProperty({ maxLength: 100, example: 'Versailles' })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  city!: string;

  @ApiProperty({
    maxLength: 200,
    description: 'Personne à contacter, visible de tout utilisateur connecté',
  })
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  contact_name!: string;

  @ApiProperty({
    maxLength: 30,
    description: 'Téléphone à appeler, visible de tout utilisateur connecté',
  })
  @Transform(trim)
  @IsString()
  @Matches(/^\+?[0-9 .()-]{6,30}$/, {
    message: 'Téléphone : chiffres, espaces, points ou tirets',
  })
  contact_phone!: string;
}

/** Modification : une pièce peut passer à 0 (épuisée, plus visible des autres). */
export class UpdateSparePartDto extends PartialType(
  OmitType(CreateSparePartDto, ['quantity'] as const),
) {
  @ApiPropertyOptional({ minimum: 0, maximum: 100000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  quantity?: number;
}

export const SPARE_PART_SORTS = ['NEAREST', 'RECENT'] as const;
export type SparePartSort = (typeof SPARE_PART_SORTS)[number];

/** D'où est mesurée la distance : établissement demandé, zone d'intervention, ou dépôt du CHR (dernière pièce). */
export const SPARE_PART_ORIGINS = [
  'ESTABLISHMENT',
  'SERVICE_AREA',
  'DEPOT',
] as const;
export type SparePartOrigin = (typeof SPARE_PART_ORIGINS)[number];

export class SearchSparePartsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    maxLength: 100,
    description:
      'Nom, marque, description ou référence (espaces, tirets et casse ignorés)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  equipment_type_id?: string;

  @ApiPropertyOptional({ example: '78' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^(\d{2}|2A|2B)$/i)
  department?: string;

  @ApiPropertyOptional({
    enum: SPARE_PART_SORTS,
    default: 'NEAREST',
    description:
      'NEAREST : la plus proche d’abord (les plus récentes sans point de départ) ; RECENT : la plus récente d’abord',
  })
  @IsOptional()
  @IsIn(SPARE_PART_SORTS)
  sort?: SparePartSort;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Établissement d’où mesurer la distance (restaurateur) ; 404 s’il n’y a pas accès',
  })
  @IsOptional()
  @IsUUID()
  from_establishment_id?: string;
}

/** Mes pièces : pagination et recherche dans son propre stock (nom, marque, référence, référence interne). */
export class ListOwnSparePartsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class SparePartTypeDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}

export class SparePartPlaceDto {
  @ApiProperty() postal_code!: string;
  @ApiProperty() city!: string;
  @ApiProperty() department_code!: string;
}

/** Pièce vue par tout utilisateur connecté : sans téléphone ni adresse (route « contact »). */
export class SparePartDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) reference!: string | null;
  @ApiProperty({ nullable: true, type: String }) brand!: string | null;
  @ApiProperty({ nullable: true, type: SparePartTypeDto })
  equipment_type!: SparePartTypeDto | null;
  @ApiProperty({ enum: SPARE_PART_CONDITIONS })
  condition!: SparePartConditionCode;
  @ApiProperty() quantity!: number;
  @ApiProperty({ nullable: true, type: Number }) price_cents!: number | null;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty() has_photo!: boolean;
  @ApiProperty({ type: SparePartPlaceDto }) place!: SparePartPlaceDto;
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Distance en km jusqu’au lieu de retrait (null sans point de départ ou adresse non localisée)',
  })
  distance_km!: number | null;
  @ApiProperty({ description: 'Nom du CHR qui propose la pièce' })
  seller_name!: string;
  @ApiProperty() updated_at!: string;
}

export class SparePartsPageDto {
  @ApiProperty({ type: [SparePartDto] }) items!: SparePartDto[];
  @ApiProperty() total!: number;
  @ApiProperty({
    enum: SPARE_PART_ORIGINS,
    nullable: true,
    description:
      'Point de départ des distances ; null : aucun connu, le tri par distance n’est pas possible',
  })
  distance_from!: SparePartOrigin | null;
}

/** Coordonnées pour obtenir la pièce (appel, retrait). */
export class SparePartContactDto {
  @ApiProperty() seller_name!: string;
  @ApiProperty() contact_name!: string;
  @ApiProperty() contact_phone!: string;
  @ApiProperty() address_line1!: string;
  @ApiProperty() postal_code!: string;
  @ApiProperty() city!: string;
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Latitude du lieu de retrait (null si l’adresse n’a pas été localisée)',
  })
  latitude!: number | null;
  @ApiProperty({ nullable: true, type: Number })
  longitude!: number | null;
}

export const OWN_SPARE_PART_ACTIONS = [
  'update',
  'withdraw',
  'set_photo',
  'remove_photo',
] as const;

/** Pièce vue par le CHR qui la propose. */
export class OwnSparePartDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) reference!: string | null;
  @ApiProperty({ nullable: true, type: String }) brand!: string | null;
  @ApiProperty({ nullable: true, type: SparePartTypeDto })
  equipment_type!: SparePartTypeDto | null;
  @ApiProperty({ enum: SPARE_PART_CONDITIONS })
  condition!: SparePartConditionCode;
  @ApiProperty() quantity!: number;
  @ApiProperty({ nullable: true, type: Number }) price_cents!: number | null;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty() has_photo!: boolean;
  @ApiProperty() address_line1!: string;
  @ApiProperty() postal_code!: string;
  @ApiProperty() city!: string;
  @ApiProperty() contact_name!: string;
  @ApiProperty() contact_phone!: string;
  @ApiProperty({
    description:
      'Adresse localisée : la pièce peut être triée par distance chez les techniciens',
  })
  located!: boolean;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Référence de la pièce dans le logiciel de stock du CHR (import ou synchronisation)',
  })
  external_ref!: string | null;
  @ApiProperty({
    description:
      'Visible des autres utilisateurs (dossier du CHR accepté, organisation active, quantité non nulle)',
  })
  visible!: boolean;
  @ApiProperty({ enum: OWN_SPARE_PART_ACTIONS, isArray: true })
  allowed_actions!: string[];
  @ApiProperty() updated_at!: string;
}

export class OwnSparePartsDto {
  @ApiProperty({ type: [OwnSparePartDto] }) items!: OwnSparePartDto[];
  @ApiProperty({ description: 'Nombre total de pièces disponibles (selon q)' })
  total!: number;
  @ApiProperty({
    description: 'Les pièces sont visibles des autres (dossier accepté)',
  })
  visible!: boolean;
}
