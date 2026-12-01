import { Module } from '@nestjs/common';
import { DatabaseHealthController } from './database-health.controller.js';
import { DatabaseHealthService } from './database-health.service.js';
import { HealthController } from './health.controller.js';

@Module({
  controllers: [HealthController, DatabaseHealthController],
  providers: [DatabaseHealthService],
})
export class HealthModule {}
