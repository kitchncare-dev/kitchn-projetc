import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { UsersModule } from '../users/users.module.js';
import { TechnicianTeamController } from './technician-team.controller.js';
import { TechnicianTeamService } from './technician-team.service.js';
import { TechniciansModule } from './technicians.module.js';

/**
 * Équipe d'une société ou d'un service technique de CHR (F10) : comptes des techniciens, mot de passe provisoire,
 * retrait. Module à part, chargé par l'API seulement : il dépend de l'authentification (mots de passe, sessions),
 * dont la configuration (JWT_SECRET) n'existe pas dans le worker. TechniciansModule, lui, est chargé par le worker
 * (diffusion, notifications) et ne doit pas importer AuthModule.
 */
@Module({
  imports: [
    AuditModule,
    AuthModule,
    OrganizationsModule,
    UsersModule,
    TechniciansModule,
  ],
  controllers: [TechnicianTeamController],
  providers: [TechnicianTeamService],
})
export class TechnicianTeamModule {}
