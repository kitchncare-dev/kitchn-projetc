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
  /[";\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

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
    o.establishment_name,
    o.city,
    o.equipment_name,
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
