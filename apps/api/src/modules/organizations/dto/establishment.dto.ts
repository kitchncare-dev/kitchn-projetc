import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';
import type { Establishment } from '../../../generated/prisma/client.js';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';
import { PHONE_PATTERN } from '../../users/dto/update-me.dto.js';

const COUNTRY = /^[A-Z]{2}$/;

/** Type de lieu (2026-12-10) : montré au technicien avec l'adresse et les consignes d'accès. */
export const ESTABLISHMENT_KINDS = [
  'RESTAURANT',
  'BAR_CAFE',
  'HOTEL',
  'SCHOOL_CANTEEN',
  'COMPANY_CANTEEN',
  'HEALTHCARE_CANTEEN',
  'DARK_KITCHEN',
  'CATERER',
  'BAKERY',
  'OTHER',
] as const;
export type EstablishmentKind = (typeof ESTABLISHMENT_KINDS)[number];

class EstablishmentOptionalFieldsDto {
  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @Length(1, 200)
  address_line2?: string | null;

  @ApiPropertyOptional({ example: 'FR', default: 'FR' })
  @IsOptional()
  @Matches(COUNTRY, {
    message: 'country_code doit être un code pays en 2 lettres majuscules',
  })
  country_code?: string;

  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @Length(1, 200)
  contact_name?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '+33 1 23 45 67 89' })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @Matches(PHONE_PATTERN, {
    message: 'contact_phone doit être un numéro de téléphone',
  })
  contact_phone?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: 2000,
    description:
      'Comment trouver le lieu : accès, étage, accueil, horaires, code de porte…',
  })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @Length(1, 2000)
  access_instructions?: string | null;

  @ApiPropertyOptional({
    enum: ESTABLISHMENT_KINDS,
    nullable: true,
    description:
      'Type de lieu : restaurant, bar ou café, hôtel, cantine scolaire, d’entreprise ou d’établissement de santé, dark kitchen, traiteur, boulangerie, autre',
  })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsIn(ESTABLISHMENT_KINDS)
  kind?: EstablishmentKind | null;
}

export class CreateEstablishmentDto extends EstablishmentOptionalFieldsDto {
  @ApiProperty({ maxLength: 200, example: 'Brasserie du Port' })
  @IsString()
  @Length(1, 200)
  name!: string;
  @ApiProperty({ maxLength: 200 })
  @IsString()
  @Length(1, 200)
  address_line1!: string;
  @ApiProperty({ maxLength: 20 })
  @IsString()
  @Length(1, 20)
  postal_code!: string;
  @ApiProperty({ maxLength: 100 }) @IsString() @Length(1, 100) city!: string;
}

export class UpdateEstablishmentDto extends EstablishmentOptionalFieldsDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  name?: string;
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  address_line1?: string;
  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @IsString()
  @Length(1, 20)
  postal_code?: string;
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  city?: string;
}

export class ListEstablishmentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    default: false,
    description: 'Inclure les établissements archivés',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  include_archived?: boolean;
}

export class SetEstablishmentMembersDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'Ensemble complet des membres ayant accès à l’établissement',
  })
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  user_ids!: string[];
}

export class EstablishmentDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) organization_id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() address_line1!: string;
  @ApiProperty({ nullable: true, type: String }) address_line2!: string | null;
  @ApiProperty() postal_code!: string;
  @ApiProperty() city!: string;
  @ApiProperty() country_code!: string;
  @ApiProperty({ nullable: true, type: String }) contact_name!: string | null;
  @ApiProperty({ nullable: true, type: String }) contact_phone!: string | null;
  @ApiProperty({ nullable: true, type: String }) access_instructions!:
    string | null;
  @ApiProperty({ enum: ESTABLISHMENT_KINDS, nullable: true })
  kind!: EstablishmentKind | null;
  @ApiProperty({
    description:
      'Une photo d’accès est enregistrée (lien : GET /v1/establishments/{id}/access-photo)',
  })
  has_access_photo!: boolean;
  @ApiProperty({ nullable: true, type: String }) archived_at!: string | null;
  @ApiProperty() created_at!: string;

  static from(establishment: Establishment): EstablishmentDto {
    return {
      id: establishment.id,
      organization_id: establishment.organizationId,
      name: establishment.name,
      address_line1: establishment.addressLine1,
      address_line2: establishment.addressLine2,
      postal_code: establishment.postalCode,
      city: establishment.city,
      country_code: establishment.countryCode,
      contact_name: establishment.contactName,
      contact_phone: establishment.contactPhone,
      access_instructions: establishment.accessInstructions,
      kind: establishment.kind,
      has_access_photo: establishment.accessPhotoFileId !== null,
      archived_at: establishment.archivedAt?.toISOString() ?? null,
      created_at: establishment.createdAt.toISOString(),
    };
  }
}

export class PaginatedEstablishmentsDto {
  @ApiProperty({ type: [EstablishmentDto] }) items!: EstablishmentDto[];
  @ApiProperty() total!: number;
}

export class EstablishmentMembersDto {
  @ApiProperty({ format: 'uuid' }) establishment_id!: string;
  @ApiProperty({ type: [String], format: 'uuid' }) user_ids!: string[];
}

export class AccessPhotoLinkDto {
  @ApiProperty({ description: 'Lien temporaire de lecture (5 minutes)' })
  url!: string;
  @ApiProperty({ format: 'date-time' }) expires_at!: string;
}
