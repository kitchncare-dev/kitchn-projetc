// Rapport rapide et devis (F15) : types et formats communs au technicien (T13) et au restaurateur (R03).
// Les montants arrivent en centimes, calculés par l'API ; rien n'est recalculé ici.

const money = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

/** Montant en centimes, affiché en euros (« 42,00 € »). */
export function formatCents(cents: number, currency = "EUR"): string {
  return currency === "EUR"
    ? money.format(cents / 100)
    : new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(cents / 100);
}

export const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

export type Diagnosis = { id: string; cause_identified: boolean; findings: string; created_at: string };

export type QuoteLineKind = "PART" | "LABOR" | "OTHER";
export type QuoteLine = {
  position: number;
  kind: QuoteLineKind;
  label: string;
  quantity: number;
  unit_price_cents: number;
  vat_rate_bp: number;
  total_cents: number;
};
export type QuoteSlot = { id: string; starts_at: string; ends_at: string };

export type QuoteHistoryEntry = {
  id: string;
  from_status: Quote["status"] | null;
  to_status: Quote["status"];
  reason: string | null;
  occurred_at: string;
};

export type Quote = {
  id: string;
  status: "SUBMITTED" | "ACCEPTED" | "TO_SCHEDULE" | "SCHEDULED" | "REFUSED" | "EXPIRED" | "REOPENED";
  version: {
    number: number;
    immediate_available: boolean;
    note: string | null;
    currency: string;
    lines: QuoteLine[];
    slots: QuoteSlot[];
    subtotal_cents: number;
    vat_cents: number;
    total_cents: number;
    travel_fee_cents: number;
    total_with_travel_fee_cents: number;
  };
  /** Obsolète : le code de démarrage se lit sur la demande (`/start-code`). */
  start_code?: { code: string; locked: boolean } | null;
  decision_deadline: string;
  scheduling_deadline: string | null;
  chosen_slot: QuoteSlot | null;
  travel_fee_included: boolean | null;
  decided_at: string | null;
  technician: { id: string; first_name: string; last_name: string };
  history: QuoteHistoryEntry[];
  allowed_actions: string[];
};

/** Choix que le devis attend du client, d'après les actions permises par l'API ; `null` : aucun. */
export type QuoteChoice = "decide" | "slot";

export function quoteChoice(quote: Quote): QuoteChoice | null {
  if (quote.allowed_actions.includes("accept") || quote.allowed_actions.includes("schedule")) return "decide";
  return quote.allowed_actions.includes("choose_slot") && quote.version.slots.length > 0 ? "slot" : null;
}

/** Même mot sur l'accueil, dans la liste et sur la demande. */
export const QUOTE_CHOICE_LABEL: Record<QuoteChoice, string> = { decide: "Devis à décider", slot: "Créneau à choisir" };

/** Devis qui attend un choix, rattaché à sa demande dans une liste. */
export type PendingQuote = {
  requestId: string;
  kind: QuoteChoice;
  totalCents: number;
  currency: string;
  deadline: string | null;
};

export const LINE_KIND_LABEL: Record<QuoteLineKind, string> = {
  PART: "Pièce",
  LABOR: "Main-d'œuvre",
  OTHER: "Autre",
};

const slotDay = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "long", timeZone: "Europe/Paris" });
const slotTime = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

/** Créneau d'intervention : « mar. 8 décembre, 09:00 – 11:00 ». */
export function slotText(slot: Pick<QuoteSlot, "starts_at" | "ends_at">): string {
  const [start, end] = [new Date(slot.starts_at), new Date(slot.ends_at)];
  return `${slotDay.format(start)}, ${slotTime.format(start)}\u00a0–\u00a0${slotTime.format(end)}`;
}
