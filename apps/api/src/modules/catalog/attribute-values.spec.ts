import {
  type AttributeSpec,
  validateAttributeValues,
} from './attribute-values.js';

const specs: AttributeSpec[] = [
  {
    code: 'power_kw',
    label: 'Puissance',
    valueType: 'NUMBER',
    allowedValues: null,
    isRequired: true,
  },
  {
    code: 'fluid',
    label: 'Fluide',
    valueType: 'ENUM',
    allowedValues: ['R290', 'R404A'],
    isRequired: false,
  },
  {
    code: 'notes',
    label: 'Remarques',
    valueType: 'TEXT',
    allowedValues: null,
    isRequired: false,
  },
  {
    code: 'three_phase',
    label: 'Triphasé',
    valueType: 'BOOLEAN',
    allowedValues: null,
    isRequired: false,
  },
];

describe('validateAttributeValues', () => {
  it('accepte des valeurs conformes et les nettoie', () => {
    expect(
      validateAttributeValues(specs, {
        power_kw: 3.5,
        fluid: 'R290',
        notes: '  bruyant ',
        three_phase: false,
      }),
    ).toEqual({
      values: {
        power_kw: 3.5,
        fluid: 'R290',
        notes: 'bruyant',
        three_phase: false,
      },
      errors: [],
    });
  });

  it('retire les valeurs facultatives vides', () => {
    expect(
      validateAttributeValues(specs, { power_kw: 0, notes: ' ', fluid: null }),
    ).toEqual({
      values: { power_kw: 0 },
      errors: [],
    });
  });

  it('signale l’obligatoire manquant, le code inconnu, le mauvais type et la valeur non permise', () => {
    const { errors } = validateAttributeValues(specs, {
      inconnu: 1,
      fluid: 'R22',
      notes: 12,
      three_phase: 'oui',
    });
    expect(errors.map((error) => error.code).sort()).toEqual([
      'fluid',
      'inconnu',
      'notes',
      'power_kw',
      'three_phase',
    ]);
  });

  it('refuse un nombre non fini', () => {
    expect(
      validateAttributeValues(specs, { power_kw: Number.NaN }).errors,
    ).toHaveLength(1);
  });
});
