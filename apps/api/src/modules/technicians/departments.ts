/**
 * Départements de France métropolitaine (R13 : zones limitées à la métropole au lancement) :
 * 01 à 95 sauf 20, plus 2A et 2B (Corse).
 */
export const METROPOLITAN_DEPARTMENTS: readonly string[] = [
  ...Array.from({ length: 19 }, (_, index) =>
    String(index + 1).padStart(2, '0'),
  ),
  '2A',
  '2B',
  ...Array.from({ length: 75 }, (_, index) => String(index + 21)),
];

const DEPARTMENTS = new Set(METROPOLITAN_DEPARTMENTS);

export function isMetropolitanDepartment(code: string): boolean {
  return DEPARTMENTS.has(code);
}

/**
 * Département d'une adresse de métropole déduit de son code postal, ou null (outre-mer, Monaco, code invalide).
 * Corse : 200xx et 201xx en Corse-du-Sud (2A), 202xx à 206xx en Haute-Corse (2B).
 * Approximation connue : quelques communes ont le code postal d'un département voisin.
 */
export function departmentFromPostalCode(postalCode: string): string | null {
  const code = postalCode.trim();
  if (!/^\d{5}$/.test(code)) return null;
  const prefix = code.slice(0, 2);
  if (prefix === '20') {
    const third = Number(code[2]);
    if (third <= 1) return '2A';
    if (third <= 6) return '2B';
    return null;
  }
  return DEPARTMENTS.has(prefix) ? prefix : null;
}
