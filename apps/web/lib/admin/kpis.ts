// Indicateurs de la plateforme (F29) : calculés par l'API (GET /v1/admin/kpis), affichés tels quels. Ici, seulement
// les types et la mise en forme (durées, taux, notes, écart avec le mois précédent).

export type PeriodKpis = {
  requests: {
    submitted: number;
    urgent: number;
    searching: number;
    assigned: number;
    completed: number;
    cancelled: number;
    no_technician: number;
  };
  delays: { acceptance_minutes: number | null; arrival_minutes: number | null; closure_minutes: number | null };
  amounts: {
    travel_count: number;
    travel_amount_cents: number;
    technician_share_cents: number;
    commission_cents: number;
    repairs_count: number;
    repairs_amount_cents: number;
    average_repair_cents: number | null;
    total_cents: number;
  };
  quality: {
    quotes_accepted: number;
    quotes_declined: number;
    quote_acceptance_rate: number | null;
    reviews_count: number;
    punctuality_average: number | null;
    competence_average: number | null;
    technicians_active: number;
    technician_signups: number;
    customer_signups: number;
  };
};

export type PlatformKpis = {
  month: string;
  previous_month: string;
  current: PeriodKpis;
  previous: PeriodKpis;
  now: {
    technicians_verified: number;
    technicians_online: number;
    dossiers_to_review: number;
    requests_searching: number;
  };
};

export const KPI_PERMISSION = "admin:analytics.read";

const integer = new Intl.NumberFormat("fr-FR");
const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export const formatCount = (value: number) => integer.format(value);

/** « 12 min », « 3 h 20 », « 2 j 4 h » ; tiret sans donnée. */
export function formatDuration(minutes: number | null): string {
  if (minutes === null) return "–";
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  if (total < 24 * 60) {
    const h = Math.floor(total / 60);
    const m = total % 60;
    return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
  }
  const d = Math.floor(total / (24 * 60));
  const h = Math.floor((total % (24 * 60)) / 60);
  return h ? `${d} j ${h} h` : `${d} j`;
}

/** Taux de 0 à 1 en pourcentage entier ; tiret sans donnée. */
export const formatRate = (rate: number | null) => (rate === null ? "–" : `${Math.round(rate * 100)} %`);

/** Note sur 5, une décimale ; tiret sans avis. */
export const formatRating = (rating: number | null) => (rating === null ? "–" : `${decimal.format(rating)} / 5`);

/** Écart avec le mois précédent : « +3 », « −2 », « = » (nombres) ou « +12 % » (montants). */
export function formatChange(current: number, previous: number, percent = false): string {
  if (current === previous) return "=";
  if (percent) {
    if (previous === 0) return "nouveau";
    const change = Math.round(((current - previous) / previous) * 100);
    return change === 0 ? "=" : `${change > 0 ? "+" : "−"}${Math.abs(change)} %`;
  }
  const diff = current - previous;
  return `${diff > 0 ? "+" : "−"}${integer.format(Math.abs(diff))}`;
}
