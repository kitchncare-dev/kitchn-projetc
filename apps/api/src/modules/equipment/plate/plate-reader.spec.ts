import type { GoogleAuth } from 'google-auth-library';
import { vi } from 'vitest';
import { findName } from './plate-catalog.js';
import {
  HttpPlateReader,
  parseReading,
  resolvePlateReaderUrl,
} from './plate-reader.js';

const URL_ = 'https://plate-reader.example.test';
const named = (...names: string[]) => names.map((name) => ({ id: name, name }));

describe('Service de lecture des plaques (ADR 0030)', () => {
  it('envoie la photo avec un jeton d’identité et lit la réponse', async () => {
    const request = vi.fn().mockResolvedValue({
      data: {
        lines: ['HOSHIZAKI'],
        model: 'IM-45',
        serial_number: ' F02317K ',
        power_kw: 0.375,
        details: [{ label: 'Tension', value: '230 V' }],
      },
    });
    const getIdTokenClient = vi.fn().mockResolvedValue({ request });
    const auth = { getIdTokenClient } as unknown as Pick<
      GoogleAuth,
      'getIdTokenClient'
    >;
    await expect(
      new HttpPlateReader(URL_, auth).read(Buffer.from('photo')),
    ).resolves.toEqual({
      lines: ['HOSHIZAKI'],
      model: 'IM-45',
      serialNumber: 'F02317K',
      powerKw: 0.38,
      details: [{ label: 'Tension', value: '230 V' }],
    });
    expect(getIdTokenClient).toHaveBeenCalledWith(URL_);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ url: `${URL_}/read`, method: 'POST' }),
    );
  });

  it('écarte une valeur qui ne tiendrait pas sur une fiche', () => {
    expect(
      parseReading({
        lines: ['a', 4],
        model: 'x'.repeat(101),
        serial_number: 12,
        power_kw: -1,
        details: [
          null,
          { label: 'Poids' },
          { label: 'x'.repeat(61), value: '1' },
          { label: 'Gaz', value: 'G20', autre: 1 },
        ],
      }),
    ).toEqual({
      lines: ['a'],
      model: null,
      serialNumber: null,
      powerKw: null,
      details: [{ label: 'Gaz', value: 'G20' }],
    });
    expect(parseReading({ lines: [] }).details).toEqual([]);
    for (const answer of [null, '', {}, '<html>'])
      expect(() => parseReading(answer)).toThrow('Réponse inattendue');
  });

  it('exige une adresse https sans chemin ; absente, la lecture est désactivée', () => {
    expect(resolvePlateReaderUrl({})).toBeNull();
    expect(resolvePlateReaderUrl({ PLATE_READER_URL: `${URL_}/` })).toBe(URL_);
    for (const value of ['http://plate-reader.test', `${URL_}/read`])
      expect(() => resolvePlateReaderUrl({ PLATE_READER_URL: value })).toThrow(
        'PLATE_READER_URL invalide',
      );
  });
});

describe('Nom du catalogue écrit sur une plaque', () => {
  it('le reconnaît sans casse ni accent, en mots entiers', () => {
    const brands = named('Électrolux Professional', 'Hoshizaki', 'True', 'GE');
    expect(findName(['ELECTROLUX  PROFESSIONAL S.p.A.'], brands)?.name).toBe(
      'Électrolux Professional',
    );
    expect(findName(['ICE', 'Hoshizaki-Europe'], brands)?.name).toBe(
      'Hoshizaki',
    );
    expect(findName(['STRUCTURE', 'GE 4'], brands)).toBeNull();
    expect(findName([], brands)).toBeNull();
  });

  it('préfère la première ligne, puis le nom le plus long', () => {
    const brands = named('Bonnet', 'Bonnet Thirode', 'Zanussi', 'Electrolux');
    expect(findName(['BONNET THIRODE'], brands)?.name).toBe('Bonnet Thirode');
    expect(findName(['ZANUSSI', 'Electrolux group'], brands)?.name).toBe(
      'Zanussi',
    );
  });
});
