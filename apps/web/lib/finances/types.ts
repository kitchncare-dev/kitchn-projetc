// Finances (F17, avant paiement) : montants engagés du mois, calculés par l'API. Rien n'est recalculé ici,
// sauf la mise en forme et l'export CSV.

export type FinanceSide = "customer" | "technician";

export type FinanceOperation = {
  id: string;
  kind: "TRAVEL" | "REPAIR";
  status: "TO_COLLECT";
  occurred_at: string;
  service_request_id: string;
  assignment_id: string;
  establishment_id: string | null;
  establishment_name: string;
  city: string;
  equipment_id: string | null;
  equipment_name: string;
  amount_cents: number;
  subtotal_cents: number | null;
  vat_cents: number | null;
  parts_cents: number | null;
  labor_cents: number | null;
  other_cents: number | null;
  net_cents: number | null;
};

export type FinanceGroup = { id: string; name: string; detail: string; total_cents: number; count: number };

export type FinanceBreakdown = { travel_cents: number; parts_cents: number; labor_cents: number; other_cents: number };

export type FinanceMonth = {
  month: string;
  total_cents: number;
  net_total_cents: number | null;
  travel_cents: number;
  repair_cents: number;
  count: number;
};

export type FinanceSummary = {
  month: string;
  currency: string;
  total_cents: number;
  travel_cents: number;
  repair_cents: number;
  repair_subtotal_cents: number;
  repair_vat_cents: number;
  net_total_cents: number | null;
  previous_total_cents: number;
  previous_net_total_cents: number | null;
  breakdown: FinanceBreakdown;
  by_establishment: FinanceGroup[];
  by_equipment: FinanceGroup[];
  operations: FinanceOperation[];
};

export type FinancePage = FinanceSummary & { fetchedAt: number };

export const FINANCE_BFF_PATH: Record<FinanceSide, string> = {
  customer: "/bff/finances",
  technician: "/bff/technicien/finances",
};

export const FINANCE_HISTORY_BFF_PATH: Record<FinanceSide, string> = {
  customer: "/bff/finances/historique",
  technician: "/bff/technicien/finances/historique",
};

export type FinanceHistoryPage = { items: FinanceMonth[]; next_before: string | null };

export const financeHistoryKey = (side: FinanceSide, ownerId: string) => ["finances-history", side, ownerId] as const;

export const financeKey = (side: FinanceSide, ownerId: string, month: string) =>
  ["finances", side, ownerId, month] as const;

export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Mois en cours à Paris (AAAA-MM). */
export function currentMonth(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit" }).formatToParts(now);
  return `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [year, m] = month.split("-").map(Number);
  const index = year * 12 + m - 1 + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

const monthFormat = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

/** « décembre 2026 » */
export function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return monthFormat.format(new Date(Date.UTC(year, m - 1, 1)));
}

export const KIND_LABEL: Record<FinanceOperation["kind"], string> = {
  TRAVEL: "Déplacement",
  REPAIR: "Réparation",
};

const csvDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeZone: "Europe/Paris" });
const csvAmount = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2).replace(".", ","));
const csvCell = (value: string) => (/[";\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

/** Export CSV (séparateur « ; », virgule décimale, BOM) : s'ouvre tel quel dans un tableur français. */
export function financeCsv(side: FinanceSide, data: FinanceSummary): string {
  const header = [
    "Date",
    "Type",
    "Établissement",
    "Ville",
    "Équipement",
    "Montant TTC",
    "Montant HT",
    "TVA",
    "Pièces TTC",
    "Main-d'œuvre TTC",
    "Autres TTC",
    ...(side === "technician" ? ["Perçu"] : []),
    "Statut",
  ];
  const rows = data.operations.map((o) => [
    csvDate.format(new Date(o.occurred_at)),
    KIND_LABEL[o.kind],
    o.establishment_name,
    o.city,
    o.equipment_name,
    csvAmount(o.amount_cents),
    csvAmount(o.subtotal_cents),
    csvAmount(o.vat_cents),
    csvAmount(o.parts_cents),
    csvAmount(o.labor_cents),
    csvAmount(o.other_cents),
    ...(side === "technician" ? [csvAmount(o.net_cents)] : []),
    "À prélever",
  ]);
  return "\uFEFF" + [header, ...rows].map((row) => row.map(csvCell).join(";")).join("\r\n") + "\r\n";
}
