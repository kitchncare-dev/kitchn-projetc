/** Caractéristique attendue pour un type d'équipement (définition + obligation). */
export interface AttributeSpec {
  code: string;
  label: string;
  valueType: 'TEXT' | 'NUMBER' | 'BOOLEAN' | 'ENUM';
  allowedValues: string[] | null;
  isRequired: boolean;
}

export type AttributeValue = string | number | boolean;
export type AttributeValues = Record<string, AttributeValue>;

export interface AttributeError {
  code: string;
  message: string;
}

export const MAX_TEXT_VALUE_LENGTH = 500;

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '')
  );
}

/**
 * Valide les valeurs de caractéristiques d'un équipement (F08) contre les caractéristiques de son type :
 * codes connus, obligatoires présents, type de valeur respecté, valeur ENUM permise.
 * Renvoie les valeurs nettoyées (textes rognés, vides retirés) et la liste des erreurs.
 */
export function validateAttributeValues(
  specs: AttributeSpec[],
  values: Record<string, unknown>,
): { values: AttributeValues; errors: AttributeError[] } {
  const byCode = new Map(specs.map((spec) => [spec.code, spec]));
  const clean: AttributeValues = {};
  const errors: AttributeError[] = [];

  for (const code of Object.keys(values)) {
    if (!byCode.has(code))
      errors.push({ code, message: 'Caractéristique inconnue pour ce type' });
  }

  for (const spec of specs) {
    const raw = values[spec.code];
    if (isEmpty(raw)) {
      if (spec.isRequired)
        errors.push({
          code: spec.code,
          message: `${spec.label} est obligatoire`,
        });
      continue;
    }
    switch (spec.valueType) {
      case 'TEXT':
        if (typeof raw !== 'string') {
          errors.push({ code: spec.code, message: 'Texte attendu' });
        } else if (raw.trim().length > MAX_TEXT_VALUE_LENGTH) {
          errors.push({
            code: spec.code,
            message: `${MAX_TEXT_VALUE_LENGTH} caractères au plus`,
          });
        } else clean[spec.code] = raw.trim();
        break;
      case 'NUMBER':
        if (typeof raw !== 'number' || !Number.isFinite(raw))
          errors.push({ code: spec.code, message: 'Nombre attendu' });
        else clean[spec.code] = raw;
        break;
      case 'BOOLEAN':
        if (typeof raw !== 'boolean')
          errors.push({ code: spec.code, message: 'Oui / non attendu' });
        else clean[spec.code] = raw;
        break;
      case 'ENUM':
        if (typeof raw !== 'string' || !spec.allowedValues?.includes(raw))
          errors.push({
            code: spec.code,
            message: `Valeur permise : ${(spec.allowedValues ?? []).join(', ')}`,
          });
        else clean[spec.code] = raw;
        break;
    }
  }
  return { values: clean, errors };
}
