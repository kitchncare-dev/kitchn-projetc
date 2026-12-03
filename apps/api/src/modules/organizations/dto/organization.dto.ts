import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';
import type { Organization } from '../../../generated/prisma/client.js';

export const ORGANIZATION_TYPES = ['CUSTOMER', 'TECHNICIAN'] as const;
const SIRET = /^[0-9]{14}$/;
const COUNTRY = /^[A-Z]{2}$/;

/** Champs modifiables d'une organisation (création et modification). */
class OrganizationFieldsDto {
  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @Length(1, 200)
  trade_name?: string | null;

  @ApiPropertyOptional({
    example: '12345678901234',
    nullable: true,
    description: '14 chiffres',
  })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @Matches(SIRET, { message: 'siret doit contenir 14 chiffres' })
  siret?: string | null;

  @ApiPropertyOptional({ example: 'SAS', maxLength: 50, nullable: true })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @Length(1, 50)
  legal_form?: string | null;

  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @Length(1, 200)
  address_line1?: string | null;

  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @Length(1, 200)
  address_line2?: string | null;

  @ApiPropertyOptional({ maxLength: 20, nullable: true })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @Length(1, 20)
  postal_code?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @Length(1, 100)
  city?: string | null;

  @ApiPropertyOptional({
    example: 'FR',
    default: 'FR',
    description: 'Code pays ISO 3166-1 alpha-2',
  })
  @IsOptional()
  @Matches(COUNTRY, {
    message: 'country_code doit être un code pays en 2 lettres majuscules',
  })
  country_code?: string;
}

export class CreateOrganizationDto extends OrganizationFieldsDto {
  @ApiProperty({
    enum: ORGANIZATION_TYPES,
    description:
      'CUSTOMER : restaurateur ; TECHNICIAN : technicien ou entreprise',
  })
  @IsIn(ORGANIZATION_TYPES)
  type!: (typeof ORGANIZATION_TYPES)[number];

  @ApiProperty({ maxLength: 200, example: 'Brasserie du Port SAS' })
  @IsString()
  @Length(1, 200)
  legal_name!: string;
}

export class UpdateOrganizationDto extends OrganizationFieldsDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  legal_name?: string;
}

export class OrganizationDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ORGANIZATION_TYPES }) type!: string;
  @ApiProperty() legal_name!: string;
  @ApiProperty({ nullable: true, type: String }) trade_name!: string | null;
  @ApiProperty({ nullable: true, type: String }) siret!: string | null;
  @ApiProperty({ nullable: true, type: String }) legal_form!: string | null;
  @ApiProperty({ nullable: true, type: String }) address_line1!: string | null;
  @ApiProperty({ nullable: true, type: String }) address_line2!: string | null;
  @ApiProperty({ nullable: true, type: String }) postal_code!: string | null;
  @ApiProperty({ nullable: true, type: String }) city!: string | null;
  @ApiProperty() country_code!: string;
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] }) status!: string;
  @ApiProperty({
    enum: ['INDEPENDENT', 'COMPANY'],
    nullable: true,
    description: 'Organisation technicienne : indépendant ou société (F10)',
  })
  technician_structure!: string | null;
  @ApiProperty() created_at!: string;

  static from(organization: Organization): OrganizationDto {
    return {
      id: organization.id,
      type: organization.type,
      legal_name: organization.legalName,
      trade_name: organization.tradeName,
      siret: organization.siret,
      legal_form: organization.legalForm,
      address_line1: organization.addressLine1,
      address_line2: organization.addressLine2,
      postal_code: organization.postalCode,
      city: organization.city,
      country_code: organization.countryCode,
      status: organization.status,
      technician_structure: organization.technicianStructure,
      created_at: organization.createdAt.toISOString(),
    };
  }
}

/** Organisation vue par l'un de ses membres : avec son rôle et ses permissions. */
export class MyOrganizationDto extends OrganizationDto {
  @ApiProperty({ example: 'CUSTOMER_OWNER' }) role!: string;
  @ApiProperty({ type: [String] }) permissions!: string[];
}

export class PaginatedMyOrganizationsDto {
  @ApiProperty({ type: [MyOrganizationDto] }) items!: MyOrganizationDto[];
  @ApiProperty() total!: number;
}
