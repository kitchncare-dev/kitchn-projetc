import { describe, expect, it } from 'vitest';
import type {
  FinanceGroupDto,
  FinanceOperationDto,
} from './dto/finances.dto.js';
import { financeCsv } from './finance-csv.js';
import { top } from './finances.service.js';

const row: FinanceOperationDto = {
  id: 'r1',
  kind: 'REPAIR',
  status: 'TO_COLLECT',
  occurred_at: '2026-12-01T09:30:00.000Z',
  service_request_id: 'sr',
  assignment_id: 'a',
  establishment_id: 'e',
  establishment_name: 'Le "Comptoir"; Lyon',
  city: 'Lyon',
  equipment_id: 'q',
  equipment_name: 'Four',
  amount_cents: 12050,
  subtotal_cents: 10042,
  vat_cents: 2008,
  parts_cents: 8000,
  labor_cents: 4050,
  other_cents: null,
  net_cents: 12050,
};

describe('financeCsv', () => {
  it('écrit un CSV lisible par un tableur français', () => {
    const csv = financeCsv('customer', [row]);
    const [header, line] = csv.replace('\uFEFF', '').split('\r\n');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(header).not.toContain('Perçu');
    expect(line).toBe(
      '01/12/2026;Réparation;"Le ""Comptoir""; Lyon";Lyon;Four;120,50;100,42;20,08;80,00;40,50;;À prélever',
    );
  });

  it('neutralise une formule glissée dans un nom', () => {
    const [, line] = financeCsv('technician', [
      {
        ...row,
        establishment_name: '=HYPERLINK("https://exemple.invalid";"Four")',
        city: '@SUM(A1)',
        equipment_name: ' +33',
      },
    ]).split('\r\n');
    expect(line).toContain(
      `;"'=HYPERLINK(""https://exemple.invalid"";""Four"")";'@SUM(A1);' +33;`,
    );
  });

  it('ajoute la colonne « Perçu » pour le technicien', () => {
    const [header, line] = financeCsv('technician', [row]).split('\r\n');
    expect(header).toContain(
      "TVA;Pièces TTC;Main-d'œuvre TTC;Autres TTC;Perçu;Statut",
    );
    expect(line.endsWith(';120,50;À prélever')).toBe(true);
  });
});

describe('top', () => {
  const groups: FinanceGroupDto[] = [70, 60, 50, 40, 30, 20, 10].map(
    (total_cents, i) => ({
      id: `g${i}`,
      name: `G${i}`,
      detail: '',
      total_cents,
      count: 1,
    }),
  );

  it('garde les 5 premiers et résume le reste en « Autres »', () => {
    const result = top(groups);
    expect(result.items.map((g) => g.id)).toEqual([
      'g0',
      'g1',
      'g2',
      'g3',
      'g4',
    ]);
    expect(result.others).toEqual({ count: 2, total_cents: 30 });
  });

  it("n'a pas d'« Autres » sous 6 groupes", () => {
    expect(top(groups.slice(0, 5)).others).toBeNull();
  });
});
