import { Logger } from '@nestjs/common';
import { checkAddress } from './address-check.js';
import { GeocodingUnavailableError } from './geocoder.js';
import { MemoryGeocoder } from './memory-geocoder.js';

const logger = new Logger('test');
const address = {
  addressLine1: '4 rue des Artisans',
  postalCode: '69007',
  city: 'Lyon',
  countryCode: 'FR',
};

describe('checkAddress', () => {
  it('adresse trouvée : sa position', async () => {
    await expect(
      checkAddress(new MemoryGeocoder(), address, logger),
    ).resolves.toEqual({ latitude: 45.7458, longitude: 4.8417 });
  });

  it('introuvable : 422 address_not_found', async () => {
    await expect(
      checkAddress(
        new MemoryGeocoder(),
        { ...address, addressLine1: '1 rue introuvable' },
        logger,
      ),
    ).rejects.toMatchObject({
      status: 422,
      response: { code: 'address_not_found' },
    });
  });

  it('service en panne : acceptée sans position ; hors de France : non vérifiée', async () => {
    const geocoder = new MemoryGeocoder();
    vi.spyOn(geocoder, 'geocode').mockRejectedValue(
      new GeocodingUnavailableError('test'),
    );
    await expect(checkAddress(geocoder, address, logger)).resolves.toBeNull();
    await expect(
      checkAddress(geocoder, { ...address, countryCode: 'BE' }, logger),
    ).resolves.toBeNull();
  });

  it('suggestions en mémoire : filtrées sur les mots saisis, sans accents', async () => {
    const items = await new MemoryGeocoder().suggest('intendance bordeaux');
    expect(items.map((s) => s.postalCode)).toEqual(['33000']);
  });
});
