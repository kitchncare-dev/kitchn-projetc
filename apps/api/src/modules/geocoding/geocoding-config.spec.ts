import { resolveGeocoder } from './geocoding-config.js';

describe('resolveGeocoder', () => {
  it('Google dès que la clé est posée', () => {
    expect(
      resolveGeocoder({ GOOGLE_MAPS_API_KEY: ' k ', ENV: 'prod' }),
    ).toEqual({ kind: 'google', apiKey: 'k' });
  });

  it('sur Cloud Run sans clé : indisponible (pas de faux géocodage en production)', () => {
    expect(resolveGeocoder({ ENV: 'dev' })).toEqual({ kind: 'unavailable' });
    expect(resolveGeocoder({ ENV: 'prod' })).toEqual({ kind: 'unavailable' });
  });

  it('en local, en test et en CI : en mémoire', () => {
    expect(resolveGeocoder({})).toEqual({ kind: 'memory' });
  });
});
