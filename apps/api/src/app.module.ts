import { Module } from '@nestjs/common';
import { DatabaseModule } from './core/database/database.module.js';
import { HealthModule } from './health/health.module.js';

/** Module racine : importe le transversal (core) puis un module par domaine (docs/architecture/vue-ensemble.md). */
@Module({
  imports: [DatabaseModule, HealthModule],
})
export class AppModule {}
