import { ApiProperty } from '@nestjs/swagger';

export class PermissionScopeDto {
  @ApiProperty({ type: [String], example: ['SUPER_ADMIN'] })
  roles!: string[];

  @ApiProperty({ type: [String], example: ['admin:role.read'] })
  permissions!: string[];
}

export class OrganizationPermissionScopeDto extends PermissionScopeDto {
  @ApiProperty({ format: 'uuid' })
  organization_id!: string;
}

/** Permissions effectives de l'utilisateur connecté. */
export class MyPermissionsDto {
  @ApiProperty({ type: PermissionScopeDto })
  platform!: PermissionScopeDto;

  @ApiProperty({
    type: [OrganizationPermissionScopeDto],
    description: 'Rôle et permissions dans chaque organisation',
  })
  organizations!: OrganizationPermissionScopeDto[];
}
