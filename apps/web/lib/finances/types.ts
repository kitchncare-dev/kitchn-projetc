// Finances (F17, avant paiement) : montants engagés du mois, calculés par l'API. Rien n'est recalculé ici.
// Le résumé ne transporte que des agrégats ; les opérations arrivent page par page, l'export CSV à la demande.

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

export type FinanceGroup = {
  id: string;
  name: string;
  detail: string;
  total_cents: number;
  count: number;
};

/** Les 5 premiers groupes, le reste résumé en « Autres ». */
export type FinanceGroups = {
  items: FinanceGroup[];
  others: { count: number; total_cents: number } | null;
};

export type FinanceBreakdown = {
  travel_cents: number;
  parts_cents: number;
  labor_cents: number;
  other_cents: number;
};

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
  net_travel_cents: number | null;
  previous_total_cents: number;
  previous_net_total_cents: number | null;
  breakdown: FinanceBreakdown;
  operations_count: number;
  by_establishment: FinanceGroups | null;
  by_equipment: FinanceGroups | null;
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

export const FINANCE_OPERATIONS_BFF_PATH: Record<FinanceSide, string> = {
  customer: "/bff/finances/operations",
  technician: "/bff/technicien/finances/operations",
};

export const FINANCE_EXPORT_BFF_PATH: Record<FinanceSide, string> = {
  customer: "/bff/finances/export",
  technician: "/bff/technicien/finances/export",
};

/** Opérations lues par page de 20, à l'ouverture de l'onglet. */
export const FINANCE_OPERATIONS_PAGE = 20;

export type FinanceOperationsPage = {
  items: FinanceOperation[];
  total: number;
};

export const financeOperationsKey = (side: FinanceSide, ownerId: string, month: string) =>
  ["finances-operations", side, ownerId, month] as const;

/**
 * Durée pendant laquelle un mois lu est tenu pour frais : un mois terminé ne bouge plus (1 h),
 * le mois en cours peut encore changer (1 min).
 */
export function financeStaleTime(month: string, now = new Date()): number {
  return month < currentMonth(now) ? 60 * 60_000 : 60_000;
}

export type FinanceHistoryPage = {
  items: FinanceMonth[];
  next_before: string | null;
};

export const financeHistoryKey = (side: FinanceSide, ownerId: string) => ["finances-history", side, ownerId] as const;

// « v2 » : forme du résumé sans la liste des opérations ; un résumé de l'ancienne forme gardé sur l'appareil
// n'est plus relu.
export const financeKey = (side: FinanceSide, ownerId: string, month: string) =>
  ["finances", "v2", side, ownerId, month] as const;

export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Mois en cours à Paris (AAAA-MM). */
export function currentMonth(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  return `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [year, m] = month.split("-").map(Number);
  const index = year * 12 + m - 1 + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

const monthFormat = new Intl.DateTimeFormat("fr-FR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** « décembre 2026 » */
export function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return monthFormat.format(new Date(Date.UTC(year, m - 1, 1)));
}

export const KIND_LABEL: Record<FinanceOperation["kind"], string> = {
  TRAVEL: "Déplacement",
  REPAIR: "Réparation",
};
