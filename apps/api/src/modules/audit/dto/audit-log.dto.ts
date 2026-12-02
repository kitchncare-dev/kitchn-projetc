import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';
import type { AuditLog } from '../../../generated/prisma/client.js';

/** Filtres de GET /v1/admin/audit-logs (tous facultatifs, combinés par ET). */
export class AuditLogQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Auteur' })
  @IsOptional()
  @IsUUID()
  actor_user_id?: string;

  @ApiPropertyOptional({ example: 'user_role.granted' })
  @IsOptional()
  @Matches(/^[a-z_]+\.[a-z_]+$/, { message: 'action invalide' })
  @Length(1, 100)
  action?: string;

  @ApiPropertyOptional({ example: 'user' })
  @IsOptional()
  @Matches(/^[a-z_]+$/, { message: 'resource_type invalide' })
  @Length(1, 50)
  resource_type?: string;

  @ApiPropertyOptional({ description: 'Identifiant de la ressource' })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  resource_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  organization_id?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Depuis cette date (incluse)',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Jusqu’à cette date (exclue)',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}

export class AuditLogDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  actor_user_id!: string | null;
  @ApiProperty({ example: 'user_role.granted' }) action!: string;
  @ApiProperty({ example: 'user' }) resource_type!: string;
  @ApiProperty({ nullable: true, type: String }) resource_id!: string | null;
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  organization_id!: string | null;
  @ApiProperty({
    nullable: true,
    type: Object,
    description: 'État avant (sans secret)',
  })
  before!: unknown;
  @ApiProperty({
    nullable: true,
    type: Object,
    description: 'État après (sans secret)',
  })
  after!: unknown;
  @ApiProperty({ nullable: true, type: String }) reason!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Identifiant de corrélation (X-Request-Id)',
  })
  request_id!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;

  static from(log: AuditLog): AuditLogDto {
    return {
      id: log.id,
      actor_user_id: log.actorUserId,
      action: log.action,
      resource_type: log.resourceType,
      resource_id: log.resourceId,
      organization_id: log.organizationId,
      before: log.before ?? null,
      after: log.after ?? null,
      reason: log.reason,
      request_id: log.requestId,
      created_at: log.createdAt.toISOString(),
    };
  }
}

export class PaginatedAuditLogsDto {
  @ApiProperty({ type: [AuditLogDto] }) items!: AuditLogDto[];
  @ApiProperty() total!: number;
}
