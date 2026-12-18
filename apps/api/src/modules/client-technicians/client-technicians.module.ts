import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { RequestsModule } from '../requests/requests.module.js';
import {
  FavoriteTechniciansController,
  RequestTechnicianController,
  TechnicianPhotoController,
} from './client-technicians.controller.js';
import { ClientTechniciansService } from './client-technicians.service.js';

/**
 * Techniciens vus par les restaurateurs qu'ils ont servis : fiche (photo, lieu de départ, avis), favoris de
 * l'organisation (lus par la diffusion pour la première vague).
 */
@Module({
  imports: [FilesModule, OrganizationsModule, RequestsModule],
  controllers: [
    RequestTechnicianController,
    TechnicianPhotoController,
    FavoriteTechniciansController,
  ],
  providers: [ClientTechniciansService],
  exports: [ClientTechniciansService],
})
export class ClientTechniciansModule {}
