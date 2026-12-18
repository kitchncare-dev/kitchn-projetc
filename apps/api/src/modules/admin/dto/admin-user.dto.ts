import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';
import type { User } from '../../../generated/prisma/client.js';
import { SessionDto } from '../../auth/dto/auth-response.dto.js';
import { UserDto } from '../../users/dto/user.dto.js';

export const USER_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Filtres de GET /v1/admin/users. */
export class AdminUserQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Recherche dans l’adresse e-mail, le prénom et le nom',
    maxLength: 100,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  q?: string;

  @ApiPropertyOptional({ enum: USER_STATUSES })
  @IsOptional()
  @IsIn(USER_STATUSES)
  status?: (typeof USER_STATUSES)[number];
}

/** Motif d'une suspension ou d'une réactivation (obligatoire, écrit dans le journal d'audit). */
export class SuspensionReasonDto {
  @ApiProperty({ minLength: 3, maxLength: 1000, example: 'Fraude signalée' })
  @Transform(trim)
  @IsString()
  @Length(3, 1000)
  @Matches(/\S/, { message: 'reason ne doit pas être vide' })
  reason!: string;
}

/** Compte vu par l'administration : profil, avec l'état de suspension. */
export class AdminUserDto extends UserDto {
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  suspended_at!: string | null;
  @ApiProperty({ nullable: true, type: String })
  suspension_reason!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description:
      'Dernière activité : dernière connexion ou dernier renouvellement de session ; null si jamais connecté',
  })
  last_activity_at!: string | null;

  static fromUser(user: User, lastActivityAt?: Date): AdminUserDto {
    return Object.assign({}, UserDto.from(user), {
      suspended_at: user.suspendedAt?.toISOString() ?? null,
      suspension_reason: user.suspensionReason,
      last_activity_at: lastActivityAt?.toISOString() ?? null,
    });
  }
}

export class PaginatedAdminUsersDto {
  @ApiProperty({ type: [AdminUserDto] }) items!: AdminUserDto[];
  @ApiProperty() total!: number;
}

export class AdminUserOrganizationDto {
  @ApiProperty({ format: 'uuid' }) organization_id!: string;
  @ApiProperty() legal_name!: string;
  @ApiProperty({ enum: ['CUSTOMER', 'TECHNICIAN'] }) type!: string;
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] }) status!: string;
  @ApiProperty({ example: 'CUSTOMER_OWNER' }) role!: string;
  @ApiProperty({ format: 'date-time' }) member_since!: string;
}

/** Détail d'un compte : profil, rôles plateforme, organisations, sessions ouvertes. */
export class AdminUserDetailDto extends AdminUserDto {
  @ApiProperty({ type: [String], example: ['SUPER_ADMIN'] })
  platform_roles!: string[];
  @ApiProperty({ type: [AdminUserOrganizationDto] })
  organizations!: AdminUserOrganizationDto[];
  @ApiProperty({ type: [SessionDto] })
  sessions!: SessionDto[];
}
