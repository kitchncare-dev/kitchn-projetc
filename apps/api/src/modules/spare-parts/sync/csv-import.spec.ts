import { CsvImportError, readSparePartsCsv } from './csv-import.js';
import { readSyncItem } from './sync-rows.js';

const csv = (text: string) => Buffer.from(text, 'utf8');

describe('readSparePartsCsv', () => {
  it('lit un export Excel français : « ; », BOM, virgule décimale, guillemets et retour à la ligne', () => {
    const { rows, errors } = readSparePartsCsv(
      csv(
        '\uFEFFRéf interne;Désignation;Marque;État;Qté;Prix\r\n' +
          'A-1;Thermostat;Rational;neuf;3;12,50\r\n' +
          'A-2;"Joint ; porte\n80 cm";;Occasion;0;\r\n',
      ),
    );
    expect(errors).toEqual([]);
    expect(rows).toEqual([
      expect.objectContaining({
        line: 2,
        externalRef: 'A-1',
        name: 'Thermostat',
        brand: 'Rational',
        condition: 'NEW',
        quantity: 3,
        priceCents: 1250,
      }),
      expect.objectContaining({
        line: 3,
        externalRef: 'A-2',
        name: 'Joint ; porte\n80 cm',
        brand: null,
        condition: 'USED',
        quantity: 0,
        priceCents: null,
      }),
    ]);
  });

  it('accepte la virgule et le Windows-1252, sans colonne de prix (prix inchangé)', () => {
    const latin1 = Buffer.from([
      ...Buffer.from('code,libelle,stock\nB1,R', 'latin1'),
      0xe9, // é en Windows-1252
      ...Buffer.from('sistance,2\n', 'latin1'),
    ]);
    const { rows } = readSparePartsCsv(latin1);
    expect(rows).toEqual([
      { line: 2, externalRef: 'B1', name: 'Résistance', quantity: 2 },
    ]);
  });

  it('rend les erreurs ligne par ligne', () => {
    const { rows, errors } = readSparePartsCsv(
      csv(
        'ref_interne;nom;quantite;prix;etat\n;Sans ref;1;;\nC1;Ok;deux;abc;cassé\nC2;Ok;5;;\n',
      ),
    );
    expect(rows.map((row) => row.externalRef)).toEqual(['C2']);
    expect(errors.map((error) => [error.line, error.message])).toEqual([
      [2, 'Référence interne manquante'],
      [3, 'Prix illisible : « abc »'],
      [3, 'État inconnu : « cassé » (neuf ou occasion)'],
      [3, 'Quantité manquante ou illisible : un nombre entier'],
    ]);
  });

  it('refuse un fichier Excel, un fichier sans colonnes obligatoires ou vide', () => {
    expect(() =>
      readSparePartsCsv(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])),
    ).toThrow(CsvImportError);
    expect(() => readSparePartsCsv(csv('nom;prix\nA;1\n'))).toThrow(
      /ref_interne/,
    );
    expect(() => readSparePartsCsv(csv('ref_interne;quantite\n'))).toThrow(
      /Aucune ligne/,
    );
  });
});

describe('readSyncItem', () => {
  it('accepte une pièce complète et refuse les champs inconnus ou mal typés', () => {
    expect(
      readSyncItem(1, {
        external_ref: 'X1',
        name: 'Moteur',
        quantity: 2,
        price_cents: 4500,
        condition: 'USED',
      }),
    ).toEqual({
      row: {
        line: 1,
        externalRef: 'X1',
        name: 'Moteur',
        quantity: 2,
        priceCents: 4500,
        condition: 'USED',
      },
    });
    const refused = readSyncItem(2, {
      external_ref: 'X2',
      quantity: 1.5,
      price_cents: '12',
      color: 'rouge',
    });
    expect('errors' in refused && refused.errors.map((e) => e.message)).toEqual(
      [
        'Champ inconnu : color',
        'quantity : nombre entier attendu',
        'price_cents : nombre entier attendu',
        'Quantité manquante ou illisible : un nombre entier',
      ],
    );
    expect(readSyncItem(3, 'texte')).toEqual({
      errors: [
        {
          line: 3,
          external_ref: null,
          message: 'Pièce attendue sous forme d’objet',
        },
      ],
    });
  });
});
