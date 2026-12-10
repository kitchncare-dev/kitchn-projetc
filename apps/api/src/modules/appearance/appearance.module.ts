import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AppearanceController } from './appearance.controller.js';
import { AppearanceService } from './appearance.service.js';

@Module({
  imports: [AuditModule],
  controllers: [AppearanceController],
  providers: [AppearanceService],
})
export class AppearanceModule {}
