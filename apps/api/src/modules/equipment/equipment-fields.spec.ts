import {
  changedFields,
  EMPTY_STATE,
  mergeEquipmentFields,
  parseDate,
  truncateDate,
} from './equipment-fields.js';

const today = new Date('2026-12-02T12:00:00.000Z');
const TYPE = '11111111-1111-4111-8111-111111111111';
const BRAND = '22222222-2222-4222-8222-222222222222';

describe('mergeEquipmentFields', () => {
  it('exige un type, du catalogue ou saisi, mais pas les deux', () => {
    expect(() => mergeEquipmentFields(EMPTY_STATE, {}, today)).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({ code: 'equipment_type_required' }),
      }),
    );
    expect(() =>
      mergeEquipmentFields(
        EMPTY_STATE,
        { equipment_type_id: TYPE, custom_type_name: 'Fumoir' },
        today,
      ),
    ).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({ code: 'equipment_type_conflict' }),
      }),
    );
  });

  it('choisir un type du catalogue efface le type saisi, et inversement ; idem pour la marque', () => {
    const custom = mergeEquipmentFields(
      EMPTY_STATE,
      { custom_type_name: 'Fumoir', custom_brand_name: 'Artisan' },
      today,
    );
    const typed = mergeEquipmentFields(
      custom,
      { equipment_type_id: TYPE, brand_id: BRAND },
      today,
    );
    expect(typed).toMatchObject({
      equipmentTypeId: TYPE,
      customTypeName: null,
      brandId: BRAND,
      customBrandName: null,
    });
    expect(
      mergeEquipmentFields(typed, { custom_type_name: 'Autre' }, today),
    ).toMatchObject({ equipmentTypeId: null, customTypeName: 'Autre' });
    expect(() =>
      mergeEquipmentFields(
        typed,
        { brand_id: BRAND, custom_brand_name: 'Artisan' },
        today,
      ),
    ).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({ code: 'brand_conflict' }),
      }),
    );
  });

  it('ramène une date approximative au 1er du mois ou au 1er janvier, et refuse le futur', () => {
    const base = { custom_type_name: 'Fumoir' };
    expect(
      mergeEquipmentFields(
        EMPTY_STATE,
        {
          ...base,
          purchase_date: '2019-07-14',
          purchase_date_precision: 'YEAR',
        },
        today,
      ),
    ).toMatchObject({
      purchaseDate: new Date('2019-01-01T00:00:00.000Z'),
      purchaseDatePrecision: 'YEAR',
    });
    expect(
      mergeEquipmentFields(
        EMPTY_STATE,
        {
          ...base,
          purchase_date: '2019-07-14',
          purchase_date_precision: 'MONTH',
        },
        today,
      ).purchaseDate,
    ).toEqual(new Date('2019-07-01T00:00:00.000Z'));
    expect(
      mergeEquipmentFields(
        EMPTY_STATE,
        { ...base, purchase_date: '2019-07-14' },
        today,
      ).purchaseDatePrecision,
    ).toBe('DAY');
    expect(() =>
      mergeEquipmentFields(
        EMPTY_STATE,
        { ...base, purchase_date: '2027-01-01' },
        today,
      ),
    ).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({ code: 'purchase_date_in_future' }),
      }),
    );
    expect(() =>
      mergeEquipmentFields(
        EMPTY_STATE,
        { ...base, purchase_date: '2023-02-30' },
        today,
      ),
    ).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({ code: 'invalid_date' }),
      }),
    );
  });

  it('n’accepte les détails de garantie et de problèmes que si la réponse est oui, et les efface sinon', () => {
    const withDetails = mergeEquipmentFields(
      EMPTY_STATE,
      {
        custom_type_name: 'Fumoir',
        warranty_status: 'YES',
        warranty_end_date: '2027-06-30',
        known_issues: 'YES',
        issue_frequency: 'SEVERAL',
        replaced_parts: 'Thermostat',
      },
      today,
    );
    expect(withDetails).toMatchObject({
      warrantyEndDate: new Date('2027-06-30T00:00:00.000Z'),
      issueFrequency: 'SEVERAL',
      replacedParts: 'Thermostat',
    });
    expect(
      mergeEquipmentFields(
        withDetails,
        { warranty_status: 'NO', known_issues: 'NO' },
        today,
      ),
    ).toMatchObject({
      warrantyEndDate: null,
      issueFrequency: null,
      replacedParts: null,
    });
    expect(() =>
      mergeEquipmentFields(
        EMPTY_STATE,
        { custom_type_name: 'Fumoir', warranty_end_date: '2027-01-01' },
        today,
      ),
    ).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({
          code: 'warranty_end_date_without_warranty',
        }),
      }),
    );
    expect(() =>
      mergeEquipmentFields(
        EMPTY_STATE,
        { custom_type_name: 'Fumoir', replaced_parts: 'Joint' },
        today,
      ),
    ).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({
          code: 'issue_details_without_issue',
        }),
      }),
    );
  });

  it('liste les champs modifiés', () => {
    const before = mergeEquipmentFields(
      EMPTY_STATE,
      { custom_type_name: 'Fumoir' },
      today,
    );
    const after = mergeEquipmentFields(
      before,
      { serial_number: 'SN-1', power_kw: 3 },
      today,
    );
    expect(changedFields(before, after)).toEqual(['serial_number', 'power_kw']);
    expect(changedFields(after, after)).toEqual([]);
  });
});

describe('dates', () => {
  it('lit une date réelle et la tronque', () => {
    expect(parseDate('2024-02-29', 'd')).toEqual(
      new Date('2024-02-29T00:00:00.000Z'),
    );
    expect(() => parseDate('2023-02-29', 'd')).toThrow();
    expect(truncateDate(new Date('2024-05-17T00:00:00.000Z'), 'MONTH')).toEqual(
      new Date('2024-05-01T00:00:00.000Z'),
    );
  });
});
