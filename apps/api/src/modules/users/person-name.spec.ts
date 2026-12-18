import { describe, expect, it } from 'vitest';
import { normalizePersonName } from './person-name.js';

describe('normalizePersonName', () => {
  it('met une majuscule initiale à un nom saisi en capitales', () => {
    expect(normalizePersonName('NAHEL')).toBe('Nahel');
    expect(normalizePersonName('RUIZ')).toBe('Ruiz');
  });

  it('met une majuscule initiale à un nom saisi en minuscules', () => {
    expect(normalizePersonName('élodie')).toBe('Élodie');
  });

  it('traite chaque partie d’un nom composé', () => {
    expect(normalizePersonName('jean-pierre')).toBe('Jean-Pierre');
    expect(normalizePersonName("O'NEIL")).toBe("O'Neil");
    expect(normalizePersonName('marie claire')).toBe('Marie Claire');
    expect(normalizePersonName('D’ARTAGNAN')).toBe('D’Artagnan');
  });

  it('garde tel quel un nom à casse mixte', () => {
    expect(normalizePersonName('McDonald')).toBe('McDonald');
    expect(normalizePersonName('de La Fontaine')).toBe('de La Fontaine');
  });

  it('retire les espaces autour et réduit ceux du milieu', () => {
    expect(normalizePersonName('  ANNE   SOPHIE ')).toBe('Anne Sophie');
  });
});
