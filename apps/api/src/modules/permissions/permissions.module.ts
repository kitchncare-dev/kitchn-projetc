import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminRolesController } from './admin-roles.controller.js';
import { PermissionsService } from './permissions.service.js';

@Module({
  imports: [AuditModule, UsersModule],
  controllers: [AdminRolesController],
  providers: [PermissionsService],
  exports: [PermissionsService],
})
export class PermissionsModule {}
