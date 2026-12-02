import { Module } from '@nestjs/common';
import { LegalModule } from '../legal/legal.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { MeController } from './me.controller.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [LegalModule, PermissionsModule],
  controllers: [MeController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
