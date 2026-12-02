import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AdminRolesController } from './admin-roles.controller.js';
import { MePermissionsController } from './me-permissions.controller.js';
import { PermissionsService } from './permissions.service.js';

@Module({
  imports: [UsersModule],
  controllers: [AdminRolesController, MePermissionsController],
  providers: [PermissionsService],
  exports: [PermissionsService],
})
export class PermissionsModule {}
