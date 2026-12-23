import sharp from 'sharp';
import {
  PHOTO_MAX_SIDE,
  sanitizePhoto,
  type DecodablePhotoType,
} from './photo-sanitizer.js';

const canvas = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#b4532a' } });

describe('Réécriture des photos (ADR 0028)', () => {
  it('efface la position GPS et le contenu caché, applique l’orientation', async () => {
    const original = await canvas(40, 20)
      .withExif({
        IFD0: { Make: 'Telephone' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 51/1 0/1' },
      })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    expect((await sharp(original).metadata()).exif).toBeDefined();
    const { data, mimeType } = await sanitizePhoto(
      Buffer.concat([original, Buffer.from('<script>charge</script>')]),
      'image/jpeg',
    );
    const metadata = await sharp(data).metadata();
    expect(mimeType).toBe('image/jpeg');
    expect(metadata.exif).toBeUndefined();
    expect(metadata.orientation).toBeUndefined();
    expect([metadata.width, metadata.height]).toEqual([20, 40]);
    expect(data.includes('<script>')).toBe(false);
  });

  it.each(['jpeg', 'png', 'webp'] as const)(
    'garde le format %s et limite le plus grand côté',
    async (format) => {
      const type: DecodablePhotoType = `image/${format}`;
      const large = await sanitizePhoto(
        await canvas(PHOTO_MAX_SIDE + 1000, 100)
          .toFormat(format)
          .toBuffer(),
        type,
      );
      expect(await sharp(large.data).metadata()).toMatchObject({
        format,
        width: PHOTO_MAX_SIDE,
        height: 75,
      });
      const small = await sanitizePhoto(
        await canvas(30, 20).toFormat(format).toBuffer(),
        type,
      );
      expect((await sharp(small.data).metadata()).width).toBe(30);
    },
  );

  it('refuse une image illisible, tronquée ou démesurée, sans bloquer la suivante', async () => {
    const jpeg = await canvas(400, 300).jpeg().toBuffer();
    const huge = await canvas(10_000, 10_000).png().toBuffer();
    const results = await Promise.allSettled([
      sanitizePhoto(Buffer.from('pas une image'), 'image/png'),
      sanitizePhoto(jpeg.subarray(0, jpeg.length / 2), 'image/jpeg'),
      sanitizePhoto(huge, 'image/png'),
      sanitizePhoto(jpeg, 'image/jpeg'),
    ]);
    expect(results.map((r) => r.status)).toEqual([
      'rejected',
      'rejected',
      'rejected',
      'fulfilled',
    ]);
    for (const result of results.slice(0, 3))
      expect((result as PromiseRejectedResult).reason).toMatchObject({
        response: { code: 'unreadable_photo' },
      });
  });
});
