import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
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
export const VALUE_TYPES = ['TEXT', 'NUMBER', 'BOOLEAN', 'ENUM'] as const;
export type ThermalClassValue = (typeof THERMAL_CLASSES)[number];
export type ValueTypeValue = (typeof VALUE_TYPES)[number];

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
/** Booléen de chaîne de requête : « true » / « false ». */
const queryBoolean = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;
const nullable = (_o: object, value: unknown) => value !== null;

// ---------------------------------------------------------------------------
// Entrées
// ---------------------------------------------------------------------------

export class CreateCategoryDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Catégorie parente (Chaud, Froid ou une sous-catégorie) : la classe thermique en est héritée',
  })
  @IsUUID()
  parent_id!: string;

  @ApiProperty({ example: 'Fours', maxLength: 100 })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  name!: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 10000, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  position?: number;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  name?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 10000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  position?: number;

  @ApiPropertyOptional({
    description:
      'false : la catégorie, ses sous-catégories et leurs types disparaissent du catalogue',
  })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class EquipmentTypeQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Catégorie, sous-catégories comprises',
  })
  @IsOptional()
  @IsUUID()
  category_id?: string;

  @ApiPropertyOptional({ enum: THERMAL_CLASSES })
  @IsOptional()
  @IsIn(THERMAL_CLASSES)
  thermal_class?: ThermalClassValue;

  @ApiPropertyOptional({ description: 'Recherche dans le nom', maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  q?: string;
}

export class AdminEquipmentTypeQueryDto extends EquipmentTypeQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrer sur l’état (par défaut : tous)',
  })
  @IsOptional()
  @Transform(queryBoolean)
  @IsBoolean()
  is_active?: boolean;
}

export class CreateEquipmentTypeDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  category_id!: string;

  @ApiProperty({ example: 'Four mixte', maxLength: 150 })
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  name!: string;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true, type: String })
  @IsOptional()
  @ValidateIf(nullable)
  @Transform(trim)
  @IsString()
  @Length(1, 1000)
  description?: string | null;
}

export class UpdateEquipmentTypeDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Nouvelle catégorie, de même classe thermique',
  })
  @IsOptional()
  @IsUUID()
  category_id?: string;

  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  name?: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    nullable: true,
    type: String,
    description: 'null : effacer',
  })
  @IsOptional()
  @ValidateIf(nullable)
  @Transform(trim)
  @IsString()
  @Length(1, 1000)
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

class AllowedValuesFields {
  @ApiPropertyOptional({
    type: [String],
    example: ['Monophasé 230 V', 'Triphasé 400 V'],
    description: 'Valeurs permises (obligatoires pour ENUM, interdites sinon)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  @Length(1, 100, { each: true })
  allowed_values?: string[];
}

export class CreateAttributeDefinitionDto extends AllowedValuesFields {
  @ApiProperty({
    example: 'power_kw',
    description:
      'Identifiant stable (minuscules, chiffres, _), jamais modifié : les valeurs des équipements y sont rattachées',
  })
  @Matches(/^[a-z][a-z0-9_]{1,49}$/, { message: 'code invalide' })
  code!: string;

  @ApiProperty({ example: 'Puissance', maxLength: 100 })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  label!: string;

  @ApiProperty({ enum: VALUE_TYPES })
  @IsIn(VALUE_TYPES)
  value_type!: ValueTypeValue;

  @ApiPropertyOptional({
    example: 'kW',
    maxLength: 20,
    description: 'Seulement pour NUMBER',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 20)
  unit?: string;
}

export class UpdateAttributeDefinitionDto extends AllowedValuesFields {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  label?: string;

  @ApiPropertyOptional({
    maxLength: 20,
    nullable: true,
    type: String,
    description: 'null : effacer',
  })
  @IsOptional()
  @ValidateIf(nullable)
  @Transform(trim)
  @IsString()
  @Length(1, 20)
  unit?: string | null;
}

export class TypeAttributeInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  attribute_definition_id!: string;

  @ApiProperty({ default: false })
  @IsBoolean()
  is_required!: boolean;
}

export class SetTypeAttributesDto {
  @ApiProperty({
    type: [TypeAttributeInputDto],
    description:
      'Ensemble complet des caractéristiques du type, dans l’ordre d’affichage',
  })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => TypeAttributeInputDto)
  attributes!: TypeAttributeInputDto[];
}

// ---------------------------------------------------------------------------
// Sorties
// ---------------------------------------------------------------------------

export class CategoryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  parent_id!: string | null;
  @ApiProperty({ enum: THERMAL_CLASSES }) thermal_class!: string;
  @ApiProperty() name!: string;
  @ApiProperty() position!: number;
  @ApiProperty() is_active!: boolean;
}

export class CategoryTreeDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: THERMAL_CLASSES }) thermal_class!: string;
  @ApiProperty() name!: string;
  @ApiProperty() position!: number;
  @ApiProperty({ type: () => [CategoryTreeDto] })
  children!: CategoryTreeDto[];
}

export class EquipmentTypeDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) category_id!: string;
  @ApiProperty() category_name!: string;
  @ApiProperty({ enum: THERMAL_CLASSES }) thermal_class!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty() is_active!: boolean;
}

export class PaginatedEquipmentTypesDto {
  @ApiProperty({ type: [EquipmentTypeDto] }) items!: EquipmentTypeDto[];
  @ApiProperty() total!: number;
}

export class AttributeDefinitionDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'power_kw' }) code!: string;
  @ApiProperty({ example: 'Puissance' }) label!: string;
  @ApiProperty({ enum: VALUE_TYPES }) value_type!: string;
  @ApiProperty({ nullable: true, type: String, example: 'kW' })
  unit!: string | null;
  @ApiProperty({ nullable: true, type: [String] })
  allowed_values!: string[] | null;
}

export class TypeAttributeDto extends AttributeDefinitionDto {
  @ApiProperty() is_required!: boolean;
  @ApiProperty() position!: number;
}

export class CategoryRefDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}

export class EquipmentTypeDetailDto extends EquipmentTypeDto {
  @ApiProperty({
    type: [CategoryRefDto],
    description:
      'Chemin depuis la racine (Chaud ou Froid) jusqu’à la catégorie',
  })
  category_path!: CategoryRefDto[];
  @ApiProperty({
    type: [TypeAttributeDto],
    description: 'Caractéristiques attendues, dans l’ordre',
  })
  attributes!: TypeAttributeDto[];
}
