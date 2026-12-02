/** Valeur écrite à la place d'un champ sensible. */
export const REDACTED = '[masqué]';

/** Noms de champs qui ne doivent jamais atteindre le journal (mot de passe, jeton, secret, empreinte…). */
const SENSITIVE_KEY =
  /pass(word)?|token|secret|hash|otp|totp|api[_-]?key|authorization|cookie|iban|card/i;

const MAX_DEPTH = 6;

/**
 * Copie d'un état (before / after) sans les champs sensibles, prête pour une colonne JSON.
 * Les dates deviennent des chaînes ISO ; les fonctions et symboles sont ignorés.
 */
export function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  if (typeof value !== 'object') {
    return typeof value === 'function' || typeof value === 'symbol'
      ? null
      : value;
  }
  if (depth >= MAX_DEPTH) return REDACTED;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined || typeof item === 'function') continue;
    result[key] = SENSITIVE_KEY.test(key) ? REDACTED : redact(item, depth + 1);
  }
  return result;
}
