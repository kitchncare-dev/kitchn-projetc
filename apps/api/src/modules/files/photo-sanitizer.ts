import { HttpStatus } from '@nestjs/common';
import sharp, { type Sharp } from 'sharp';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { MAX_FILE_BYTES, type AcceptedMimeType } from './file-type.js';

/** Plus grand côté d'une photo enregistrée : même limite que la compression du navigateur (décision du 2026-12-21). */
export const PHOTO_MAX_SIDE = 3000;
/** Pixels au plus avant décodage : une petite image compressée peut sinon occuper des gigaoctets une fois décodée. */
export const PHOTO_MAX_PIXELS = 50_000_000;
const QUALITY = 90;

/** Types que l'API sait décoder ; le HEIC (codec sous brevets, absent de sharp) suit le circuit de l'antivirus. */
export type DecodablePhotoType = 'image/jpeg' | 'image/png' | 'image/webp';

export function isDecodablePhoto(
  type: AcceptedMimeType,
): type is DecodablePhotoType {
  return type === 'image/jpeg' || type === 'image/png' || type === 'image/webp';
}

// Une photo à la fois par instance : la mémoire de l'API est comptée (ADR 0028)
sharp.cache(false);
sharp.concurrency(1);
let queue: Promise<unknown> = Promise.resolve();

function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => undefined);
  return result;
}

/**
 * Réécrit une photo (ADR 0028) : décodée puis réencodée, donc ni contenu caché après l'image, ni métadonnées
 * (position GPS, appareil, date). L'orientation de l'appareil est appliquée, jamais d'agrandissement.
 */
export function sanitizePhoto(
  data: Buffer,
  type: DecodablePhotoType,
): Promise<{ data: Buffer; mimeType: DecodablePhotoType }> {
  return oneAtATime(async () => {
    const image = sharp(data, {
      limitInputPixels: PHOTO_MAX_PIXELS,
      failOn: 'error',
    })
      .autoOrient()
      .resize({
        width: PHOTO_MAX_SIDE,
        height: PHOTO_MAX_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      });
    try {
      const output = await encode(image, type);
      if (output.length <= MAX_FILE_BYTES)
        return { data: output, mimeType: type };
      // Un PNG très détaillé peut grossir : JPEG, bien plus léger, sur fond blanc
      return {
        data: await image
          .clone()
          .flatten({ background: '#ffffff' })
          .jpeg({ quality: QUALITY })
          .toBuffer(),
        mimeType: 'image/jpeg',
      };
    } catch {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Photo illisible ou trop grande (50 mégapixels au plus) : essayez une autre photo',
        'unreadable_photo',
      );
    }
  });
}

function encode(image: Sharp, type: DecodablePhotoType): Promise<Buffer> {
  if (type === 'image/png') return image.clone().png().toBuffer();
  if (type === 'image/webp')
    return image.clone().webp({ quality: QUALITY, effort: 2 }).toBuffer();
  return image.clone().jpeg({ quality: QUALITY }).toBuffer();
}
