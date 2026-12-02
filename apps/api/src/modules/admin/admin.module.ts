import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminUsersService } from './admin-users.service.js';

/** Back-office initial (F06) : orchestre les modules propriétaires des données, sans table propre. */
@Module({
  imports: [
    AuditModule,
    AuthModule,
    OrganizationsModule,
    PermissionsModule,
    UsersModule,
  ],
  controllers: [AdminUsersController],
  providers: [AdminUsersService],
})
export class AdminModule {}
