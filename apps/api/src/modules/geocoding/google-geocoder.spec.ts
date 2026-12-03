import { GeocodingUnavailableError } from './geocoder.js';
import { GoogleGeocoder } from './google-geocoder.js';

const ADDRESS = {
  addressLine1: '4 rue des Artisans',
  postalCode: '69007',
  city: 'Lyon',
  countryCode: 'FR',
};

function fakeFetch(body: unknown, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
}

describe('GoogleGeocoder', () => {
  it('interroge Google, limité au pays et au code postal, et renvoie la position', async () => {
    const fetchImpl = fakeFetch({
      status: 'OK',
      results: [
        {
          types: ['street_address'],
          geometry: { location: { lat: 45.7458, lng: 4.8417 } },
        },
      ],
    });
    const point = await new GoogleGeocoder('clé', fetchImpl).geocode(ADDRESS);
    expect(point).toEqual({ latitude: 45.7458, longitude: 4.8417 });
    const url = fetchImpl.mock.calls[0][0] as URL;
    expect(url.searchParams.get('address')).toBe(
      '4 rue des Artisans, 69007, Lyon',
    );
    expect(url.searchParams.get('components')).toBe(
      'country:FR|postal_code:69007',
    );
    expect(url.searchParams.get('key')).toBe('clé');
  });

  it('adresse introuvable ou trop vague : null', async () => {
    await expect(
      new GoogleGeocoder('clé', fakeFetch({ status: 'ZERO_RESULTS' })).geocode(
        ADDRESS,
      ),
    ).resolves.toBeNull();
    await expect(
      new GoogleGeocoder(
        'clé',
        fakeFetch({
          status: 'OK',
          results: [
            {
              types: ['country', 'political'],
              geometry: { location: { lat: 46, lng: 2 } },
            },
          ],
        }),
      ).geocode(ADDRESS),
    ).resolves.toBeNull();
  });

  it('refus, quota, erreur HTTP ou réseau : service indisponible', async () => {
    for (const fetchImpl of [
      fakeFetch({ status: 'REQUEST_DENIED', error_message: 'clé invalide' }),
      fakeFetch({ status: 'OVER_QUERY_LIMIT' }),
      fakeFetch({}, 500),
      vi.fn().mockRejectedValue(new TypeError('fetch failed')),
    ]) {
      await expect(
        new GoogleGeocoder('clé', fetchImpl).geocode(ADDRESS),
      ).rejects.toBeInstanceOf(GeocodingUnavailableError);
    }
  });
});
