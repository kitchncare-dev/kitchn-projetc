import type { SparePartConditionCode } from '../dto/spare-part.dto.js';

/**
 * Ligne à synchroniser (import d'un fichier ou route de synchronisation), déjà contrôlée. `undefined` : colonne absente
 * (valeur inchangée ou valeur par défaut) ; `null` : colonne présente mais vide.
 */
export interface SyncRow {
  /** Numéro de ligne du fichier (en-tête = 1) ou rang dans la liste envoyée (à partir de 1) */
  line: number;
  externalRef: string;
  name?: string;
  reference?: string | null;
  brand?: string | null;
  condition?: SparePartConditionCode;
  quantity: number;
  priceCents?: number | null;
  description?: string | null;
}

export interface SyncRowError {
  line: number;
  external_ref: string | null;
  message: string;
}

export const MAX_SYNC_ROWS = 2000;
/** Pièces au plus par appel de la route de synchronisation (corps JSON limité à 100 Ko) : envoyer par lots. */
export const MAX_SYNC_ITEMS = 200;
export const MAX_QUANTITY = 100_000;
export const MAX_PRICE_CENTS = 100_000_000;

const LIMITS = {
  externalRef: 100,
  name: 200,
  reference: 100,
  brand: 100,
  description: 2000,
} as const;

/** « 12,50 », « 12.5 », « 1 234,50 € » → 1250 ; vide → null ; illisible → undefined. */
export function parseEurosToCents(raw: string): number | null | undefined {
  const cleaned = raw.replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.');
  if (cleaned === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return undefined;
  return Math.round(Number(cleaned) * 100);
}

/** « 3 », « 3,0 », « 3.00 » → 3 ; sinon undefined. */
export function parseQuantity(raw: string): number | undefined {
  const cleaned = raw.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!/^\d+(\.0+)?$/.test(cleaned)) return undefined;
  return Number.parseInt(cleaned, 10);
}

/** « neuf », « neuve », « new » → NEW ; « occasion », « usagé », « reconditionné », « used » → USED. */
export function parseCondition(
  raw: string,
): SparePartConditionCode | null | undefined {
  const value = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  if (value === '') return null;
  if (['neuf', 'neuve', 'new', 'n'].includes(value)) return 'NEW';
  if (
    [
      'occasion',
      'usage',
      'usagee',
      'used',
      'reconditionne',
      'reconditionnee',
      'o',
    ].includes(value)
  )
    return 'USED';
  return undefined;
}

type Text = string | null | undefined;

/** Contrôle d'une ligne reçue (valeurs déjà converties) ; renvoie la ligne ou ses erreurs. */
export function checkRow(
  line: number,
  values: {
    externalRef: Text;
    name?: Text;
    reference?: Text;
    brand?: Text;
    description?: Text;
    condition?: SparePartConditionCode | null;
    quantity: number | undefined;
    priceCents?: number | null;
  },
): { row: SyncRow } | { errors: SyncRowError[] } {
  const ref = values.externalRef?.trim() ?? '';
  const errors: string[] = [];
  if (ref === '') errors.push('Référence interne manquante');
  else if (ref.length > LIMITS.externalRef)
    errors.push('Référence interne trop longue (100 caractères au plus)');
  if (values.quantity === undefined)
    errors.push('Quantité manquante ou illisible : un nombre entier');
  else if (values.quantity < 0 || values.quantity > MAX_QUANTITY)
    errors.push('Quantité : entre 0 et 100 000');
  if (
    values.priceCents !== undefined &&
    values.priceCents !== null &&
    (values.priceCents < 0 || values.priceCents > MAX_PRICE_CENTS)
  )
    errors.push('Prix : entre 0 et 1 000 000 €');
  const text = (value: Text, max: number, label: string) => {
    if (value === undefined) return undefined;
    const trimmed = value?.trim() ?? '';
    if (trimmed.length > max)
      errors.push(`${label} trop long (${max} caractères au plus)`);
    return trimmed === '' ? null : trimmed;
  };
  const name = text(values.name, LIMITS.name, 'Nom');
  const reference = text(values.reference, LIMITS.reference, 'Référence');
  const brand = text(values.brand, LIMITS.brand, 'Marque');
  const description = text(
    values.description,
    LIMITS.description,
    'Description',
  );
  if (errors.length > 0)
    return {
      errors: errors.map((message) => ({
        line,
        external_ref: ref || null,
        message,
      })),
    };
  return {
    row: {
      line,
      externalRef: ref,
      ...(name !== undefined && name !== null ? { name } : {}),
      ...(reference !== undefined ? { reference } : {}),
      ...(brand !== undefined ? { brand } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(values.condition ? { condition: values.condition } : {}),
      quantity: values.quantity as number,
      ...(values.priceCents !== undefined
        ? { priceCents: values.priceCents }
        : {}),
    },
  };
}

const ITEM_KEYS = new Set([
  'external_ref',
  'name',
  'reference',
  'brand',
  'condition',
  'quantity',
  'price_cents',
  'description',
]);

/** Contrôle d'une pièce reçue par la route de synchronisation (JSON) ; erreurs rendues ligne par ligne. */
export function readSyncItem(
  line: number,
  raw: unknown,
): { row: SyncRow } | { errors: SyncRowError[] } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return {
      errors: [
        {
          line,
          external_ref: null,
          message: 'Pièce attendue sous forme d’objet',
        },
      ],
    };
  const item = raw as Record<string, unknown>;
  const ref = typeof item.external_ref === 'string' ? item.external_ref : null;
  const errors: SyncRowError[] = [];
  const fail = (message: string) =>
    errors.push({ line, external_ref: ref?.trim() || null, message });
  for (const key of Object.keys(item))
    if (!ITEM_KEYS.has(key)) fail(`Champ inconnu : ${key}`);
  const text = (key: string): Text => {
    const value = item[key];
    if (value === undefined || value === null) return value;
    if (typeof value === 'string') return value;
    fail(`${key} : texte attendu`);
    return undefined;
  };
  const integer = (key: string): number | null | undefined => {
    const value = item[key];
    if (value === undefined || value === null) return value;
    if (typeof value === 'number' && Number.isInteger(value)) return value;
    fail(`${key} : nombre entier attendu`);
    return undefined;
  };
  let condition: SparePartConditionCode | null | undefined;
  if (item.condition !== undefined && item.condition !== null) {
    if (item.condition === 'NEW' || item.condition === 'USED')
      condition = item.condition;
    else fail('condition : NEW ou USED');
  }
  const quantity = integer('quantity');
  const priceCents = integer('price_cents');
  const checked = checkRow(line, {
    externalRef: text('external_ref'),
    name: text('name'),
    reference: text('reference'),
    brand: text('brand'),
    description: text('description'),
    condition: condition ?? null,
    quantity: quantity ?? undefined,
    ...(priceCents !== undefined ? { priceCents } : {}),
  });
  if ('errors' in checked) errors.push(...checked.errors);
  return errors.length > 0 ? { errors } : checked;
}
