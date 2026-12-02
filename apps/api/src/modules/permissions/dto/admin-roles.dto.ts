import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import type { Permission } from '../../../generated/prisma/client.js';
import type { RoleWithPermissions } from '../permissions.service.js';

export class RoleDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'SUPER_ADMIN' }) code!: string;
  @ApiProperty({ enum: ['PLATFORM', 'CUSTOMER', 'TECHNICIAN'] }) scope!: string;
  @ApiProperty({ type: [String], example: ['admin:role.read'] })
  permissions!: string[];
  @ApiProperty({
    description: 'SUPER_ADMIN possède implicitement toutes les permissions',
  })
  all_permissions!: boolean;

  static from(role: RoleWithPermissions): RoleDto {
    return {
      id: role.id,
      code: role.code,
      scope: role.scope,
      permissions: role.permissionCodes,
      all_permissions: role.code === 'SUPER_ADMIN',
    };
  }
}

export class PermissionDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'admin:role.read' }) code!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;

  static from(permission: Permission): PermissionDto {
    return {
      id: permission.id,
      code: permission.code,
      description: permission.description,
    };
  }
}

export class SetRolePermissionsDto {
  @ApiProperty({
    type: [String],
    example: ['admin:role.read'],
    description: 'Ensemble complet des permissions du rôle',
  })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @Matches(/^[a-z_]+(:[a-z_]+)?\.[a-z_]+$/, {
    each: true,
    message: 'code de permission invalide',
  })
  permission_codes!: string[];
}

export class AssignRoleDto {
  @ApiProperty({ format: 'uuid', description: 'Rôle plateforme à attribuer' })
  @IsUUID()
  role_id!: string;
}

export class UserRolesDto {
  @ApiProperty({ format: 'uuid' }) user_id!: string;
  @ApiProperty({ type: [String], example: ['SUPER_ADMIN'] }) roles!: string[];
  @ApiProperty({ type: [String] }) permissions!: string[];
}
