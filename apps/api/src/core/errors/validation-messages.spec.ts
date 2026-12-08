import { describe, expect, it } from 'vitest';

import { frenchValidationMessage } from './validation-messages.js';

describe('frenchValidationMessage', () => {
  it('traduit les messages par défaut de class-validator', () => {
    expect(
      frenchValidationMessage(
        'price_increase_percent',
        'price_increase_percent must not be greater than 100',
      ),
    ).toBe('100 au plus.');
    expect(
      frenchValidationMessage(
        'base_cents',
        'base_cents must not be less than 1',
      ),
    ).toBe('1 au moins.');
    expect(
      frenchValidationMessage(
        'zone_a_km',
        'zone_a_km must be an integer number',
      ),
    ).toBe('Nombre entier attendu.');
    expect(
      frenchValidationMessage(
        'name',
        'name must be shorter than or equal to 100 characters',
      ),
    ).toBe('100 caractères au plus.');
    expect(
      frenchValidationMessage(
        'urgency',
        'urgency must be one of the following values: URGENT, NORMAL',
      ),
    ).toBe('Valeur non autorisée.');
    expect(
      frenchValidationMessage('ids', 'each value in ids must be a UUID'),
    ).toBe('Identifiant invalide.');
    expect(
      frenchValidationMessage('foo', 'property foo should not exist'),
    ).toBe('Champ non accepté.');
  });

  it('retire le nom du champ des messages écrits dans les DTO', () => {
    expect(
      frenchValidationMessage('siret', 'siret doit contenir 14 chiffres'),
    ).toBe('Doit contenir 14 chiffres.');
    expect(
      frenchValidationMessage('postal_code', 'postal_code : 5 chiffres'),
    ).toBe('5 chiffres.');
    expect(
      frenchValidationMessage('reason', 'reason ne doit pas être vide'),
    ).toBe('Ne doit pas être vide.');
    expect(frenchValidationMessage('code', 'code invalide')).toBe(
      'Code invalide.',
    );
  });
});
