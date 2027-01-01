import {
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthThrottlerGuard } from '../../auth/auth-throttler.guard.js';
import { MAX_FILE_BYTES } from '../../files/file-type.js';
import type { UploadedFileData } from '../../files/files.service.js';
import {
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../../organizations/require-organization-permission.decorator.js';
import { EQUIPMENT_MANAGE } from '../equipment.service.js';
import { PlateReadingDto } from './plate-reading.dto.js';
import { PlateReadingsService } from './plate-readings.service.js';

/** Scan de la plaque signalétique (F32, ADR 0030). */
@ApiTags('équipements : plaque signalétique')
@ApiBearerAuth()
@Controller('v1/organizations/:id/equipment-plate-readings')
export class PlateReadingsController {
  constructor(private readonly readings: PlateReadingsService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(EQUIPMENT_MANAGE)
  // Une lecture occupe une instance de plate-reader jusqu'à une minute : 20 par heure et par personne
  @UseGuards(AuthThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 3_600_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'JPEG, PNG ou WebP, 10 Mo au plus',
        },
      },
    },
  })
  @ApiOperation({
    summary:
      'Lire une photo de plaque signalétique : champs proposés, rien d’enregistré',
  })
  @ApiOkResponse({ type: PlateReadingDto })
  @ApiTooManyRequestsResponse({ description: 'Plus de 20 lectures par heure' })
  @ApiServiceUnavailableResponse({
    description: 'Lecture indisponible (plate_reader_unavailable)',
  })
  read(
    @Param('id', UUID_PARAM) _id: string,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<PlateReadingDto> {
    return this.readings.read(file);
  }
}
