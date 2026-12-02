import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';
import type { Organization } from '../../../generated/prisma/client.js';
import { EstablishmentDto } from '../../organizations/dto/establishment.dto.js';
import { MemberDto } from '../../organizations/dto/member.dto.js';
import {
  ORGANIZATION_TYPES,
  OrganizationDto,
} from '../../organizations/dto/organization.dto.js';

export const ORGANIZATION_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;

/** Filtres de GET /v1/admin/organizations. */
export class AdminOrganizationQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description:
      'Recherche dans la raison sociale, le nom commercial, la ville ; début du SIRET',
    maxLength: 100,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 100)
  q?: string;

  @ApiPropertyOptional({ enum: ORGANIZATION_TYPES })
  @IsOptional()
  @IsIn(ORGANIZATION_TYPES)
  type?: (typeof ORGANIZATION_TYPES)[number];

  @ApiPropertyOptional({ enum: ORGANIZATION_STATUSES })
  @IsOptional()
  @IsIn(ORGANIZATION_STATUSES)
  status?: (typeof ORGANIZATION_STATUSES)[number];
}

/** Organisation vue par l'administration : avec suspension, archivage et créateur. */
export class AdminOrganizationDto extends OrganizationDto {
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  suspended_at!: string | null;
  @ApiProperty({ nullable: true, type: String })
  suspension_reason!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  archived_at!: string | null;
  @ApiProperty({ format: 'uuid' }) created_by!: string;

  static fromOrganization(organization: Organization): AdminOrganizationDto {
    return Object.assign({}, OrganizationDto.from(organization), {
      suspended_at: organization.suspendedAt?.toISOString() ?? null,
      suspension_reason: organization.suspensionReason,
      archived_at: organization.archivedAt?.toISOString() ?? null,
      created_by: organization.createdById,
    });
  }
}

export class PaginatedAdminOrganizationsDto {
  @ApiProperty({ type: [AdminOrganizationDto] })
  items!: AdminOrganizationDto[];
  @ApiProperty() total!: number;
}

/** Détail : les 100 premiers membres actifs et établissements (archivés compris), avec leur nombre total. */
export class AdminOrganizationDetailDto extends AdminOrganizationDto {
  @ApiProperty({ type: [MemberDto] }) members!: MemberDto[];
  @ApiProperty() members_total!: number;
  @ApiProperty({ type: [EstablishmentDto] })
  establishments!: EstablishmentDto[];
  @ApiProperty() establishments_total!: number;
}
