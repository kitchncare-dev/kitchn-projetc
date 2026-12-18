import { resolveGeocoder } from './geocoding-config.js';

describe('resolveGeocoder', () => {
  it('sur Cloud Run : API Adresse de l’État, sans clé', () => {
    expect(resolveGeocoder({ ENV: 'dev' })).toEqual({ kind: 'ban' });
    expect(resolveGeocoder({ ENV: 'prod' })).toEqual({ kind: 'ban' });
  });

  it('en local, en test et en CI : en mémoire, sauf demande explicite', () => {
    expect(resolveGeocoder({})).toEqual({ kind: 'memory' });
    expect(resolveGeocoder({ GEOCODER: 'ban' })).toEqual({ kind: 'ban' });
  });
});
