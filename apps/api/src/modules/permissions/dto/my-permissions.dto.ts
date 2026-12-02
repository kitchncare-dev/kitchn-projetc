import { ApiProperty } from '@nestjs/swagger';

export class PermissionScopeDto {
  @ApiProperty({ type: [String], example: ['SUPER_ADMIN'] })
  roles!: string[];

  @ApiProperty({ type: [String], example: ['admin:role.read'] })
  permissions!: string[];
}

/** Permissions effectives de l'utilisateur connecté. */
export class MyPermissionsDto {
  @ApiProperty({ type: PermissionScopeDto })
  platform!: PermissionScopeDto;

  @ApiProperty({
    type: [PermissionScopeDto],
    description: 'Permissions par organisation (disponible avec F04)',
  })
  organizations!: PermissionScopeDto[];
}
