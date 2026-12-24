import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { LegalModule } from '../legal/legal.module.js';
import { MeController } from './me.controller.js';
import { ProfilePhotoService } from './profile-photo.service.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [FilesModule, LegalModule],
  controllers: [MeController],
  providers: [UsersService, ProfilePhotoService],
  exports: [UsersService],
})
export class UsersModule {}
