import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  VIDEO_MAX_DURATION_S,
  VIDEO_MAX_SOURCE_BYTES,
  VIDEO_SOURCE_TYPES,
} from '../video-config.js';

// ---------------------------------------------------------------------------
// Entrées
// ---------------------------------------------------------------------------

/** Vidéo à envoyer (ADR 0026) : ce que le navigateur sait du fichier avant l'envoi direct au stockage. */
export class PrepareVideoDto {
  @ApiProperty({ maxLength: 255, example: 'fuite-chambre-froide.mov' })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  file_name!: string;

  @ApiProperty({ enum: [...VIDEO_SOURCE_TYPES], example: 'video/quicktime' })
  @IsIn([...VIDEO_SOURCE_TYPES])
  content_type!: string;

  @ApiProperty({ minimum: 1, maximum: VIDEO_MAX_SOURCE_BYTES })
  @IsInt()
  @Min(1)
  @Max(VIDEO_MAX_SOURCE_BYTES)
  size_bytes!: number;
}

/** Variante d'un téléchargement : le fichier, ou l'image d'aperçu d'une vidéo. */
export class MediaDownloadQueryDto {
  @ApiPropertyOptional({
    enum: ['poster'],
    description: "Image d'aperçu d'une vidéo (JPEG) au lieu de la vidéo",
  })
  @IsOptional()
  @IsIn(['poster'])
  variant?: 'poster';
}

// ---------------------------------------------------------------------------
// Sorties
// ---------------------------------------------------------------------------

export class VideoUploadDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Identifiant à rappeler à la fin de l’envoi',
  })
  upload_id!: string;
  @ApiProperty({
    description:
      'Session de dépôt reprenable Cloud Storage : le navigateur y envoie le fichier (PUT), directement. Secret.',
  })
  upload_url!: string;
  @ApiProperty({ example: VIDEO_MAX_DURATION_S }) max_duration_s!: number;
}

export class VideoCapabilityDto {
  @ApiProperty({
    description:
      'Envoi de vidéos disponible (sinon, l’interface cache le bouton)',
  })
  enabled!: boolean;
  @ApiProperty({ example: VIDEO_MAX_DURATION_S }) max_duration_s!: number;
  @ApiProperty({ example: VIDEO_MAX_SOURCE_BYTES }) max_bytes!: number;
  @ApiProperty({ type: [String] }) accepted_types!: string[];
}

export class MediaCapabilitiesDto {
  @ApiProperty({ type: VideoCapabilityDto }) video!: VideoCapabilityDto;
}

/** Champs d'état d'un média dans les DTO des pièces jointes et des messages (ADR 0026). */
export const MEDIA_STATUSES = [
  'READY',
  'UPLOADING',
  'PENDING',
  'PROCESSING',
  'FAILED',
] as const;
