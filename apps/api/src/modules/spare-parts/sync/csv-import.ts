import {
  MAX_SYNC_ROWS,
  checkRow,
  parseCondition,
  parseEurosToCents,
  parseQuantity,
  type SyncRow,
  type SyncRowError,
} from './sync-rows.js';

/**
 * Lecture d'un fichier CSV de pièces (F31, R28), tel qu'Excel ou un logiciel de stock l'exporte : séparateur « ; »,
 * « , » ou tabulation, encodage UTF-8 (avec ou sans BOM) ou Windows-1252, guillemets et retours à la ligne dans un
 * champ, virgule décimale. Aucune dépendance : le format est simple et le fichier limité (2 Mo, 2 000 lignes).
 */

export class CsvImportError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

type Column =
  | 'externalRef'
  | 'name'
  | 'reference'
  | 'brand'
  | 'condition'
  | 'quantity'
  | 'price'
  | 'description';

/** En-têtes reconnus (sans accents, en minuscules, espaces et tirets remplacés par « _ »). */
const ALIASES: Record<Column, string[]> = {
  externalRef: [
    'ref_interne',
    'reference_interne',
    'code_interne',
    'code_article',
    'code',
    'sku',
    'external_ref',
    'id_article',
  ],
  name: ['nom', 'designation', 'libelle', 'article', 'name'],
  reference: ['reference', 'ref', 'ref_fabricant', 'reference_fabricant'],
  brand: ['marque', 'fabricant', 'brand'],
  condition: ['etat', 'condition'],
  quantity: ['quantite', 'qte', 'stock', 'quantity', 'qty'],
  price: [
    'prix',
    'prix_unitaire',
    'prix_ht',
    'prix_indicatif',
    'price',
    'tarif',
  ],
  description: ['description', 'commentaire', 'remarque', 'notes'],
};

/** Modèle proposé au téléchargement (en-têtes et un exemple). */
export const CSV_TEMPLATE_HEADER =
  'ref_interne;nom;reference;marque;etat;quantite;prix;description';

export function decodeCsv(buffer: Buffer): string {
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  )
    throw new CsvImportError(
      'Fichier Excel (.xlsx) : enregistrez-le au format CSV (« Fichier », « Enregistrer sous », « CSV »), puis importez-le.',
      'unsupported_file_type',
    );
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    // Export Excel en français : Windows-1252
    text = new TextDecoder('windows-1252').decode(buffer);
  }
  return text.replace(/^\uFEFF/, '');
}

function detectSeparator(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts = [';', ',', '\t'].map(
    (sep) => [sep, firstLine.split(sep).length - 1] as const,
  );
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0]![1] > 0 ? counts[0]![0] : ';';
}

/** Découpe RFC 4180 : guillemets doublés, séparateurs et retours à la ligne entre guillemets. */
export function parseCsvRecords(
  text: string,
  separator: string,
): { line: number; cells: string[] }[] {
  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let recordLine = 1;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else {
        if (char === '\n') line++;
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell === '') quoted = true;
    else if (char === separator) {
      cells.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      cells.push(cell);
      records.push({ line: recordLine, cells });
      cells = [];
      cell = '';
      line++;
      recordLine = line;
    } else cell += char;
  }
  if (cell !== '' || cells.length > 0) {
    cells.push(cell);
    records.push({ line: recordLine, cells });
  }
  return records.filter((record) =>
    record.cells.some((value) => value.trim() !== ''),
  );
}

const normalizeHeader = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-.]+/g, '_');

/** Lit le fichier : lignes valides et erreurs ligne par ligne ; erreur générale si le fichier est inexploitable. */
export function readSparePartsCsv(buffer: Buffer): {
  rows: SyncRow[];
  errors: SyncRowError[];
} {
  const text = decodeCsv(buffer);
  const records = parseCsvRecords(text, detectSeparator(text));
  const [header, ...data] = records;
  if (!header) throw new CsvImportError('Fichier vide.', 'empty_file');
  const index = new Map<Column, number>();
  header.cells.forEach((raw, position) => {
    const name = normalizeHeader(raw);
    for (const [column, aliases] of Object.entries(ALIASES) as [
      Column,
      string[],
    ][])
      if (aliases.includes(name) && !index.has(column))
        index.set(column, position);
  });
  if (!index.has('externalRef') || !index.has('quantity'))
    throw new CsvImportError(
      'Colonnes « ref_interne » et « quantite » obligatoires : partez du modèle à télécharger.',
      'missing_columns',
    );
  if (data.length === 0)
    throw new CsvImportError(
      'Aucune ligne de pièce dans le fichier.',
      'empty_file',
    );
  if (data.length > MAX_SYNC_ROWS)
    throw new CsvImportError(
      `Fichier trop long : ${MAX_SYNC_ROWS} lignes au plus par import.`,
      'too_many_rows',
    );

  const rows: SyncRow[] = [];
  const errors: SyncRowError[] = [];
  for (const record of data) {
    const cell = (column: Column) => {
      const position = index.get(column);
      return position === undefined
        ? undefined
        : (record.cells[position] ?? '').trim();
    };
    const price = cell('price');
    const condition = cell('condition');
    const quantity = cell('quantity');
    const cents = price === undefined ? undefined : parseEurosToCents(price);
    const conditionCode =
      condition === undefined ? undefined : parseCondition(condition);
    const lineErrors: SyncRowError[] = [];
    const ref = cell('externalRef') ?? null;
    if (cents === undefined && price !== undefined)
      lineErrors.push({
        line: record.line,
        external_ref: ref,
        message: `Prix illisible : « ${price} »`,
      });
    if (conditionCode === undefined && condition !== undefined)
      lineErrors.push({
        line: record.line,
        external_ref: ref,
        message: `État inconnu : « ${condition} » (neuf ou occasion)`,
      });
    const checked = checkRow(record.line, {
      externalRef: ref,
      name: cell('name'),
      reference: cell('reference'),
      brand: cell('brand'),
      description: cell('description'),
      condition: conditionCode ?? null,
      quantity: quantity === undefined ? undefined : parseQuantity(quantity),
      ...(cents !== undefined ? { priceCents: cents } : {}),
    });
    if ('errors' in checked) lineErrors.push(...checked.errors);
    if (lineErrors.length > 0) errors.push(...lineErrors);
    else if ('row' in checked) rows.push(checked.row);
  }
  return { rows, errors };
}
