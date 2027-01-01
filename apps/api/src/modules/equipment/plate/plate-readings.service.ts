import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ApiException } from '../../../core/errors/api-exceptions.js';
import { BrandsService } from '../../catalog/brands.service.js';
import { CatalogService } from '../../catalog/catalog.service.js';
import {
  FilesService,
  type UploadedFileData,
} from '../../files/files.service.js';
import { findName } from './plate-catalog.js';
import { PlateReader, type PlateReading } from './plate-reader.js';
import type { PlateReadingDto } from './plate-reading.dto.js';

/** Lecture d'une plaque signalétique (F32, ADR 0030) : des champs proposés, rien d'enregistré. */
@Injectable()
export class PlateReadingsService {
  private readonly logger = new Logger(PlateReadingsService.name);

  constructor(
    private readonly files: FilesService,
    private readonly reader: PlateReader,
    private readonly brands: BrandsService,
    private readonly catalog: CatalogService,
  ) {}

  async read(upload: UploadedFileData | undefined): Promise<PlateReadingDto> {
    // Photo réécrite comme tout dépôt : ni position GPS, ni contenu caché
    const photo = await this.files.prepare(upload);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.mimeType))
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Photo attendue au format JPEG, PNG ou WebP',
        'unsupported_file_type',
      );
    const reading = await this.ask(photo.data);
    const [brands, types] = await Promise.all([
      this.brands.activeNames(),
      this.catalog.selectableTypeNames(),
    ]);
    const brand = findName(reading.lines, brands);
    const type = findName(reading.lines, types);
    return {
      brand_id: brand?.id ?? null,
      brand_name: brand?.name ?? null,
      equipment_type_id: type?.id ?? null,
      equipment_type_name: type?.name ?? null,
      model: reading.model,
      serial_number: reading.serialNumber,
      power_kw: reading.powerKw,
      plate_details: reading.details,
    };
  }

  private async ask(image: Buffer): Promise<PlateReading> {
    try {
      return await this.reader.read(image);
    } catch (error) {
      // Le message seul : l'erreur d'un appel HTTP porte aussi la photo envoyée
      this.logger.warn(
        `plate_reader_failed : ${error instanceof Error ? error.message : 'erreur'}`,
      );
      throw new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'La lecture des plaques est momentanément indisponible : remplir les champs à la main',
        'plate_reader_unavailable',
      );
    }
  }
}
