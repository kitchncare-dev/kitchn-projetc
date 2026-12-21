import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import { MediaCapabilitiesDto } from './dto/video.dto.js';
import { FilesService } from './files.service.js';
import {
  VIDEO_MAX_DURATION_S,
  VIDEO_MAX_SOURCE_BYTES,
  VIDEO_SOURCE_TYPES,
} from './video-config.js';

@ApiTags('fichiers')
@Controller('v1/me')
export class MediaController {
  constructor(private readonly files: FilesService) {}

  @Get('media-capabilities')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Médias que l’on peut envoyer : vidéos disponibles ou non, durée et taille maximales (ADR 0026)',
  })
  @ApiOkResponse({ type: MediaCapabilitiesDto })
  capabilities(): MediaCapabilitiesDto {
    return {
      video: {
        enabled: this.files.videoEnabled,
        max_duration_s: VIDEO_MAX_DURATION_S,
        max_bytes: VIDEO_MAX_SOURCE_BYTES,
        accepted_types: [...VIDEO_SOURCE_TYPES],
      },
    };
  }
}
