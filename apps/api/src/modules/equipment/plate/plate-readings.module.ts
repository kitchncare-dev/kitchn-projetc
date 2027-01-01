import { Module } from '@nestjs/common';
import { CatalogModule } from '../../catalog/catalog.module.js';
import { FilesModule } from '../../files/files.module.js';
import { OrganizationsModule } from '../../organizations/organizations.module.js';
import {
  DisabledPlateReader,
  HttpPlateReader,
  PlateReader,
  resolvePlateReaderUrl,
} from './plate-reader.js';
import { PlateReadingsController } from './plate-readings.controller.js';
import { PlateReadingsService } from './plate-readings.service.js';

/**
 * Lecture des plaques signalétiques (F32, ADR 0030). À part d'EquipmentModule, que le worker charge aussi : la limite
 * par personne vient d'AuthModule, réservé à l'API (JWT_SECRET).
 */
@Module({
  imports: [CatalogModule, FilesModule, OrganizationsModule],
  controllers: [PlateReadingsController],
  providers: [
    PlateReadingsService,
    // Service plate-reader s'il est déployé, sinon 503 et saisie à la main
    {
      provide: PlateReader,
      useFactory: (): PlateReader => {
        const url = resolvePlateReaderUrl();
        return url ? new HttpPlateReader(url) : new DisabledPlateReader();
      },
    },
  ],
})
export class PlateReadingsModule {}
