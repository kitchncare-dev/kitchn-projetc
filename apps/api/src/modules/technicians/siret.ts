/** SIREN de La Poste : ses établissements ont une clé particulière (somme des chiffres multiple de 5). */
const LA_POSTE_SIREN = '356000000';

/**
 * SIRET valide : 14 chiffres et clé de Luhn correcte (cas particulier de La Poste).
 * Ne dit pas que l'établissement existe : l'administration le vérifie avec le justificatif d'immatriculation.
 */
export function isValidSiret(value: string): boolean {
  if (!/^\d{14}$/.test(value)) return false;
  const digits = Array.from({ length: 14 }, (_, index) => Number(value[index]));
  if (value.startsWith(LA_POSTE_SIREN) && value !== '35600000000048') {
    return digits.reduce((sum, digit) => sum + digit, 0) % 5 === 0;
  }
  const sum = digits.reduce((total, digit, index) => {
    // Depuis la gauche sur 14 chiffres : on double les chiffres de rang pair (1er, 3e…)
    if (index % 2 === 0) {
      const doubled = digit * 2;
      return total + (doubled > 9 ? doubled - 9 : doubled);
    }
    return total + digit;
  }, 0);
  return sum % 10 === 0;
}
