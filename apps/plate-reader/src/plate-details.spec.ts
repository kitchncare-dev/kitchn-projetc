import { readDetails } from './plate-details.js';

const read = (text: string, power: number | null = null) =>
  Object.fromEntries(readDetails(text.split('\n'), power).map(({ label, value }) => [label, value]));

describe('Autres informations d’une plaque', () => {
  it('lit une plaque de froid', () =>
    expect(
      read(
        'LIEBHERR\nTyp: FKvsl 5410\nSerien-Nr. 81.442.107.3\nNutzinhalt / Volume utile 520 L\nKlimaklasse SN-T\nKältemittel R600a 65 g\nTension 220-240 V ~\nPuissance 150 W\nDégivrage 210 W\nAnnée 2021\nIP 20\nPoids 89 kg\nMade in Austria\nTempérature : -18/-22 °C',
        0.15,
      ),
    ).toEqual({
      Capacité: '520 L',
      'Classe climatique': 'SN-T',
      'Fluide frigorigène': 'R600a',
      'Charge de fluide': '65 g',
      Tension: '220-240 V',
      Dégivrage: '210 W',
      'Année de fabrication': '2021',
      'Indice de protection': 'IP20',
      Poids: '89 kg',
      'Fabriqué en': 'Austria',
      Température: '-18/-22 °C',
    }));

  it('lit une plaque de gaz', () =>
    expect(read('CAT II2E+3+\nGaz G20 20 mbar\nGaz G25 25 mbar\nDébit calorifique Qn 28,0 kW\nPIN 1312BQ4327')).toEqual({
      'Catégorie de gaz': 'II2E+3+',
      Gaz: 'G20 20 mbar, G25 25 mbar',
      'Débit calorifique': '28,0 kW',
      'Numéro PIN': '1312BQ4327',
    }));

  it('sépare les grandeurs d’une même ligne', () =>
    expect(read('400V 3N~ 50/60Hz 16A 12 kW IPX4', 12)).toEqual({
      Tension: '400 V',
      Phases: '3N~',
      Fréquence: '50/60 Hz',
      Intensité: '16 A',
      'Indice de protection': 'IPX4',
    }));

  it('propose aussi ce qu’elle ne connaît pas, avec le libellé de la plaque', () =>
    expect(read('Boiler 5,7 kW\nProgramme : Éco\nConsommation 2,96 m3/h')).toEqual({
      Boiler: '5,7 kW',
      Programme: 'Éco',
      Consommation: '2,96 m3/h',
    }));

  it('lit une valeur sur la ligne suivante', () => expect(read('WEIGHT\n74 kg\nKLIMAKLASSE\nSN-T')).toEqual({ Poids: '74 kg', 'Classe climatique': 'SN-T' }));

  it.each(['S/N: AB12345', 'Model: IM-45', 'Type : 1234B N° de série : 0098-4471', 'Tél : 01 02 03 04 05', 'www: exemple.fr', 'RATIONAL AG D-86899 Landsberg', '10-1/1', ''])(
    'ne propose rien pour : %s',
    (line) => expect(read(line)).toEqual({}),
  );

  it('reste rapide et borné', () => {
    const started = Date.now();
    readDetails(['A '.repeat(150), '1 '.repeat(150), 'Ab-'.repeat(100), ...Array.from({ length: 200 }, (_, i) => `Cuve ${'x'.repeat(i % 30)} : ${i} L`)], null);
    expect(readDetails(Array.from({ length: 99 }, (_, i) => `Cuve${'x'.repeat(i)}: 5 L`), null).length).toBeLessThanOrEqual(30);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
