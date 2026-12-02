import { Module } from '@nestjs/common';
import { DatabaseModule } from './core/database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { LegalModule } from './modules/legal/legal.module.js';
import { OrganizationsModule } from './modules/organizations/organizations.module.js';
import { PermissionsModule } from './modules/permissions/permissions.module.js';
import { UsersModule } from './modules/users/users.module.js';

/** Module racine : importe le transversal (core) puis un module par domaine (docs/architecture/vue-ensemble.md). */
@Module({
  imports: [
    DatabaseModule,
    HealthModule,
    AuthModule,
    UsersModule,
    LegalModule,
    PermissionsModule,
    OrganizationsModule,
  ],
})
export class AppModule {}
