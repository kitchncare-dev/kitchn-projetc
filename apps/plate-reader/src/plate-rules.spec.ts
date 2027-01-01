import { readFields } from './plate-rules.js';

const read = (text: string) => readFields(text.split('\n'));

describe('Champs d’une plaque', () => {
  // Textes lus sur quatre plaques inventées (essai du 2027-01-01)
  it.each([
    [
      'ELECTROLUX PROFESSIONAL\nMod. E7FRED1GF0\nPNC 371081\nSer. No. 72410023\nTYPE FR15L\n400V 3N~ 50/60Hz 12 kW\nCE IPX4\nMade in Italy',
      { model: 'E7FRED1GF0', serial_number: '72410023', power_kw: 12 },
    ],
    [
      'HOSHIZAKI EUROPE LTD\nICE MAKER\nMODEL\nIM-45CNE-HC\nSERIAL No.\nF02317K\n230V 50Hz 1.9A\nREFRIGERANT R290 75g',
      { model: 'IM-45CNE-HC', serial_number: 'F02317K', power_kw: null },
    ],
    [
      'RATIONAL AG D-86899 Landsberg\nTyp LM100DE Nr. E11SJ23082904512\n10-1/1\n3 NAC 400V 50/60Hz\n18,9 kW IPX5\nBaujahr 2023/08',
      { model: 'LM100DE', serial_number: 'E11SJ23082904512', power_kw: 18.9 },
    ],
    [
      'BONNET THIRODE\nType : 1234B N° de série : 0098-4471\nPuissance : 9000 W\nAnnée 2019\nTension 400 V TRI+N',
      { model: '1234B', serial_number: '0098-4471', power_kw: 9 },
    ],
  ])('lit une plaque entière %#', (text, fields) => expect(read(text)).toEqual(fields));

  it.each([
    'S/N: AB12345',
    'S/N AB12345 230V',
    'SN:AB12345',
    'S.N. AB12345',
    'Serial Number: AB12345',
    'Numéro de série AB12345',
    'No série : AB12345',
    'Serien-Nr. AB12345',
    'Seriennummer AB12345',
    'Fabr.-Nr.: AB12345',
    'Matricola AB12345',
    'N. di serie AB12345',
    'Número de serie: AB12345',
  ])('reconnaît le libellé du numéro de série : %s', (line) => expect(read(line).serial_number).toBe('AB12345'));

  it.each([
    ['Modèle : SCC WE 101', 'SCC WE 101'],
    ['Modell: CM 61 400V', 'CM 61'],
    ['Modello FX-20 Matricola 99881', 'FX-20'],
    ['MODEL No. KF-22', 'KF-22'],
    ['Model/Type: GN1410TN', 'GN1410TN'],
    ['Mod. SILVER', 'SILVER'],
  ])('reconnaît le libellé du modèle : %s', (line, model) => expect(read(line).model).toBe(model));

  it('préfère le libellé clair à un « Nr. » sans rapport', () =>
    expect(read('Service-Nr. 9988123-01\nSerien-Nr. 81.442.107.3').serial_number).toBe('81.442.107.3'));

  it('choisit la puissance totale, puis celle qui n’a pas d’autre précision', () => {
    expect(read('Gesamtanschluss 7,9 kW\nTank 5,3 kW\nBoiler 5,7 kW').power_kw).toBe(7.9);
    expect(read('Puissance 150 W\nDégivrage 210 W').power_kw).toBe(0.15);
    expect(read('Puissance nominale : 9 kW\nPuissance nominale : 12 kW').power_kw).toBeNull();
    expect(read('Puissance gaz 21 kW\nPuissance électrique 0,3 kW').power_kw).toBeNull();
  });

  it('garde ensemble les groupes d’un numéro de série', () =>
    expect(read('S/N 7241 0023 50Hz').serial_number).toBe('7241 0023'));

  it.each(['Type de gaz : G20', 'Type G20', 'Gas type: R290', 'Type: I', 'SNACK BAR 2000', 'Modèle : ', 'Type de pose B22'])(
    'ne prend pas pour un champ : %s',
    (line) => expect(read(line)).toEqual({ model: null, serial_number: null, power_kw: null }),
  );

  it('laisse vide un champ qui a deux valeurs', () => {
    expect(read('S/N 11112222\nMod. A10\nS/N 33334444\nMod. B20')).toMatchObject({ serial_number: null, model: null });
    expect(read('Gaz 21 kW\nElec 0,3 kW').power_kw).toBeNull();
    expect(read('Puissance 9 kW (9000 W)').power_kw).toBe(9);
  });

  it('ne devine pas quand les libellés se suivent avant les valeurs', () =>
    expect(read('MODEL\nSERIAL No.\nIM-45\nF02317K')).toMatchObject({ model: null, serial_number: null }));

  it('lit les puissances, pas les autres grandeurs', () => {
    expect(read('9.000 W').power_kw).toBe(9);
    expect(read('0.75kW').power_kw).toBe(0.75);
    for (const line of ['12 kWh', '230 V', '50 kW/h', 'IPX5 W', '0 kW']) expect(read(line).power_kw).toBeNull();
  });

  it('accepte un texte vide ou très long', () => {
    expect(readFields([])).toEqual({ model: null, serial_number: null, power_kw: null });
    const started = Date.now();
    read(`S/N ${'1 '.repeat(20_000)}`);
    read('N. '.repeat(5_000));
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
