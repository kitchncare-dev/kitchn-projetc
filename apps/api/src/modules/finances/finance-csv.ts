import type { FinanceOperationDto } from './dto/finances.dto.js';

// Export CSV des finances : séparateur « ; », virgule décimale et BOM, pour s'ouvrir tel quel dans un tableur
// français. Produit par l'API, seulement quand la personne clique sur « Exporter ».

const KIND: Record<FinanceOperationDto['kind'], string> = {
  TRAVEL: 'Déplacement',
  REPAIR: 'Réparation',
};

const date = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'short',
  timeZone: 'Europe/Paris',
});
const amount = (cents: number | null) =>
  cents === null ? '' : (cents / 100).toFixed(2).replace('.', ',');
const cell = (value: string) =>
  /[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
/** Texte saisi par quelqu'un (nom, ville) : une apostrophe devant =, +, -, @… empêche le tableur d'y voir une formule. */
const text = (value: string) =>
  /^\s*[=+\-@]|^[\t\r]/.test(value) ? `'${value}` : value;

export function financeCsv(
  side: 'customer' | 'technician',
  rows: FinanceOperationDto[],
): string {
  const technician = side === 'technician';
  const header = [
    'Date',
    'Type',
    'Établissement',
    'Ville',
    'Équipement',
    'Montant TTC',
    'Montant HT',
    'TVA',
    'Pièces TTC',
    "Main-d'œuvre TTC",
    'Autres TTC',
    ...(technician ? ['Perçu'] : []),
    'Statut',
  ];
  const lines = rows.map((o) => [
    date.format(new Date(o.occurred_at)),
    KIND[o.kind],
    text(o.establishment_name),
    text(o.city),
    text(o.equipment_name),
    amount(o.amount_cents),
    amount(o.subtotal_cents),
    amount(o.vat_cents),
    amount(o.parts_cents),
    amount(o.labor_cents),
    amount(o.other_cents),
    ...(technician ? [amount(o.net_cents)] : []),
    'À prélever',
  ]);
  return (
    '\uFEFF' +
    [header, ...lines].map((row) => row.map(cell).join(';')).join('\r\n') +
    '\r\n'
  );
}
