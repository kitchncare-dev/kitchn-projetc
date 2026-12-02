import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';
import { THERMAL_CLASSES } from './catalog.dto.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const queryBoolean = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

export class BrandQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Seulement les marques proposées pour ce type de produit (suggestions)',
  })
  @IsOptional()
  @IsUUID()
  equipment_type_id?: string;

  @ApiPropertyOptional({
    description: 'Recherche dans le nom (saisie en cours)',
    maxLength: 100,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  q?: string;
}

export class AdminBrandQueryDto extends BrandQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrer sur l’état (par défaut : toutes)',
  })
  @IsOptional()
  @Transform(queryBoolean)
  @IsBoolean()
  is_active?: boolean;
}

export class CreateBrandDto {
  @ApiProperty({ example: 'Rational', maxLength: 100 })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  name!: string;
}

export class UpdateBrandDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  name?: string;

  @ApiPropertyOptional({
    description:
      'false : la marque n’est plus proposée (les équipements qui l’utilisent la gardent)',
  })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class SetBrandTypesDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'Ensemble complet des types de produits de la marque',
  })
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  equipment_type_ids!: string[];
}

export class BrandDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Rational' }) name!: string;
  @ApiProperty() is_active!: boolean;
}

export class BrandTypeRefDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Four mixte' }) name!: string;
  @ApiProperty({ enum: THERMAL_CLASSES }) thermal_class!: string;
}

export class AdminBrandDto extends BrandDto {
  @ApiProperty({ type: [BrandTypeRefDto] })
  equipment_types!: BrandTypeRefDto[];
}

export class PaginatedBrandsDto {
  @ApiProperty({ type: [BrandDto] }) items!: BrandDto[];
  @ApiProperty() total!: number;
}

export class PaginatedAdminBrandsDto {
  @ApiProperty({ type: [AdminBrandDto] }) items!: AdminBrandDto[];
  @ApiProperty() total!: number;
}
