import { BanGeocoder, BAN_SEARCH_URL } from './ban-geocoder.js';
import { GeocodingUnavailableError } from './geocoder.js';

const ADDRESS = {
  addressLine1: '4 rue des Artisans',
  postalCode: '69007',
  city: 'Lyon',
  countryCode: 'FR',
};

const feature = (over: Record<string, unknown> = {}) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [4.8417, 45.7458] },
  properties: {
    label: '4 Rue des Artisans 69007 Lyon',
    name: '4 Rue des Artisans',
    postcode: '69007',
    city: 'Lyon',
    type: 'housenumber',
    score: 0.92,
    ...over,
  },
});

function fakeFetch(body: unknown, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
}

describe('BanGeocoder', () => {
  it('géocode une adresse : index adresse, code postal imposé, position [lon, lat] retournée', async () => {
    const fetchImpl = fakeFetch({ features: [feature()] });
    const point = await new BanGeocoder(fetchImpl).geocode(ADDRESS);
    expect(point).toEqual({ latitude: 45.7458, longitude: 4.8417 });
    const url = fetchImpl.mock.calls[0][0] as URL;
    expect(`${url.origin}${url.pathname}`).toBe(BAN_SEARCH_URL);
    expect(url.searchParams.get('q')).toBe('4 rue des Artisans 69007 Lyon');
    expect(url.searchParams.get('postcode')).toBe('69007');
    expect(url.searchParams.get('index')).toBe('address');
  });

  it('introuvable : aucun résultat, ville seule, score faible ou autre code postal', async () => {
    for (const body of [
      { features: [] },
      { features: [feature({ type: 'municipality', name: 'Lyon' })] },
      { features: [feature({ score: 0.3 })] },
      { features: [feature({ postcode: '69002' })] },
    ])
      await expect(
        new BanGeocoder(fakeFetch(body)).geocode(ADDRESS),
      ).resolves.toBeNull();
    // Hors de France : pas d'appel
    const fetchImpl = fakeFetch({ features: [feature()] });
    await expect(
      new BanGeocoder(fetchImpl).geocode({ ...ADDRESS, countryCode: 'BE' }),
    ).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('service en panne ou réponse inattendue : indisponible', async () => {
    await expect(
      new BanGeocoder(fakeFetch({}, 503)).geocode(ADDRESS),
    ).rejects.toBeInstanceOf(GeocodingUnavailableError);
    await expect(
      new BanGeocoder(fakeFetch({ oops: true })).geocode(ADDRESS),
    ).rejects.toBeInstanceOf(GeocodingUnavailableError);
    await expect(
      new BanGeocoder(
        vi.fn().mockRejectedValue(new TypeError('fetch failed')),
      ).suggest('rue'),
    ).rejects.toBeInstanceOf(GeocodingUnavailableError);
  });

  it('suggestions : autocomplétion, seules les adresses précises sont gardées', async () => {
    const fetchImpl = fakeFetch({
      features: [
        feature(),
        feature({ type: 'municipality', name: 'Lyon', label: 'Lyon' }),
        { geometry: {}, properties: { type: 'street' } },
      ],
    });
    const items = await new BanGeocoder(fetchImpl).suggest(
      ' 4 rue des art ',
      3,
    );
    expect(items).toEqual([
      {
        label: '4 Rue des Artisans 69007 Lyon',
        addressLine1: '4 Rue des Artisans',
        postalCode: '69007',
        city: 'Lyon',
        latitude: 45.7458,
        longitude: 4.8417,
      },
    ]);
    const url = fetchImpl.mock.calls[0][0] as URL;
    expect(url.searchParams.get('autocomplete')).toBe('1');
    expect(url.searchParams.get('limit')).toBe('3');
    expect(url.searchParams.get('q')).toBe('4 rue des art');
  });
});
