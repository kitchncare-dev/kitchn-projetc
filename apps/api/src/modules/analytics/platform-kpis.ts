import type { NowKpisDto, PeriodKpisDto } from './dto/platform-kpis.dto.js';

/** Valeur numérique renvoyée par PostgreSQL : integer, bigint ou numeric (Decimal de Prisma). */
export type SqlNumber = number | bigint | { toString(): string } | null;

/** Ligne de app.platform_kpis (migration 20261218221742_platform_kpis). */
export interface PlatformKpisRow {
  requests_submitted: SqlNumber;
  requests_urgent: SqlNumber;
  requests_searching: SqlNumber;
  requests_assigned: SqlNumber;
  requests_completed: SqlNumber;
  requests_cancelled: SqlNumber;
  requests_no_technician: SqlNumber;
  median_acceptance_minutes: SqlNumber;
  median_arrival_minutes: SqlNumber;
  median_closure_minutes: SqlNumber;
  travel_count: SqlNumber;
  travel_amount_cents: SqlNumber;
  travel_technician_cents: SqlNumber;
  repairs_count: SqlNumber;
  repairs_amount_cents: SqlNumber;
  quotes_accepted: SqlNumber;
  quotes_declined: SqlNumber;
  reviews_count: SqlNumber;
  punctuality_average: SqlNumber;
  competence_average: SqlNumber;
  technicians_active: SqlNumber;
  technician_signups: SqlNumber;
  customer_signups: SqlNumber;
  technicians_verified: SqlNumber;
  technicians_online: SqlNumber;
  dossiers_to_review: SqlNumber;
  requests_searching_now: SqlNumber;
}

/** Nombre ou null (médiane ou moyenne sans donnée). */
export function nullableNumber(value: SqlNumber): number | null {
  if (value === null) return null;
  const parsed = Number(typeof value === 'number' ? value : value.toString());
  return Number.isFinite(parsed) ? parsed : null;
}

/** Compteur ou montant : 0 sans donnée. */
export function count(value: SqlNumber): number {
  return nullableNumber(value) ?? 0;
}

/** Part de 0 à 1, arrondie à trois décimales ; null si le total est nul. */
export function ratio(part: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((part / total) * 1000) / 1000;
}

/** Indicateurs d'une période, à partir de la ligne SQL (définitions : F29-analytics-pilotage.md). */
export function toPeriodKpis(row: PlatformKpisRow): PeriodKpisDto {
  const travelAmount = count(row.travel_amount_cents);
  const technicianShare = count(row.travel_technician_cents);
  const repairsCount = count(row.repairs_count);
  const repairsAmount = count(row.repairs_amount_cents);
  const accepted = count(row.quotes_accepted);
  const declined = count(row.quotes_declined);
  return {
    requests: {
      submitted: count(row.requests_submitted),
      urgent: count(row.requests_urgent),
      searching: count(row.requests_searching),
      assigned: count(row.requests_assigned),
      completed: count(row.requests_completed),
      cancelled: count(row.requests_cancelled),
      no_technician: count(row.requests_no_technician),
    },
    delays: {
      acceptance_minutes: nullableNumber(row.median_acceptance_minutes),
      arrival_minutes: nullableNumber(row.median_arrival_minutes),
      closure_minutes: nullableNumber(row.median_closure_minutes),
    },
    amounts: {
      travel_count: count(row.travel_count),
      travel_amount_cents: travelAmount,
      technician_share_cents: technicianShare,
      commission_cents: Math.max(0, travelAmount - technicianShare),
      repairs_count: repairsCount,
      repairs_amount_cents: repairsAmount,
      average_repair_cents:
        repairsCount > 0 ? Math.round(repairsAmount / repairsCount) : null,
      total_cents: travelAmount + repairsAmount,
    },
    quality: {
      quotes_accepted: accepted,
      quotes_declined: declined,
      quote_acceptance_rate: ratio(accepted, accepted + declined),
      reviews_count: count(row.reviews_count),
      punctuality_average: nullableNumber(row.punctuality_average),
      competence_average: nullableNumber(row.competence_average),
      technicians_active: count(row.technicians_active),
      technician_signups: count(row.technician_signups),
      customer_signups: count(row.customer_signups),
    },
  };
}

export function toNowKpis(row: PlatformKpisRow): NowKpisDto {
  return {
    technicians_verified: count(row.technicians_verified),
    technicians_online: count(row.technicians_online),
    dossiers_to_review: count(row.dossiers_to_review),
    requests_searching: count(row.requests_searching_now),
  };
}
