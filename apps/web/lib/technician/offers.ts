// Propositions (T10, T11, F14) et missions (T12, T13) du technicien : types et clés partagés entre le serveur et le
// navigateur. Les montants arrivent en centimes ; aucun calcul de prix n'est fait ici.

import type { Urgency } from "@/lib/customer/requests";

export const OFFERS_PAGE_SIZE = 20;

export type EquipmentSnapshot = {
  display_name?: string;
  thermal_class?: "HOT" | "COLD";
  equipment_type?: { name: string } | null;
  custom_type_name?: string | null;
  brand?: { name: string } | null;
  custom_brand_name?: string | null;
  model?: string | null;
  power_kw?: number | null;
  known_issues?: string | null;
  issue_frequency?: string | null;
  serial_number?: string | null;
  location_in_establishment?: string | null;
};

export type Place = {
  city: string;
  postal_code: string;
  name: string | null;
  address_line1: string | null;
  address_line2: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  access_instructions: string | null;
};

export type Offer = {
  id: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "EXPIRED" | "TAKEN" | "WITHDRAWN";
  service_request_id: string;
  urgency: Urgency;
  scheduled_for: string | null;
  description: string;
  equipment: EquipmentSnapshot;
  place: Place;
  distance_km: number | null;
  travel_fee_cents: number;
  currency: string;
  zone: string;
  price_increased: boolean;
  offered_at: string;
  responded_at: string | null;
  allowed_actions: string[];
};

export type OffersPage = { items: Offer[]; total: number; fetchedAt: number };

/** Onglets de la liste : `undefined` = en attente (choix par défaut de l'API). */
export const OFFER_TABS: { value: Offer["status"]; label: string }[] = [
  { value: "PENDING", label: "En attente" },
  { value: "ACCEPTED", label: "Acceptées" },
  { value: "DECLINED", label: "Déclinées" },
  { value: "TAKEN", label: "Prises par un autre" },
  { value: "EXPIRED", label: "Expirées" },
];

export const OFFER_STATUS_LABEL: Record<Offer["status"], string> = {
  PENDING: "En attente de votre réponse",
  ACCEPTED: "Acceptée",
  DECLINED: "Déclinée",
  EXPIRED: "Expirée",
  TAKEN: "Prise par un autre technicien",
  WITHDRAWN: "Retirée par le client",
};

export const TECH_URGENCY_LABEL: Record<Urgency, string> = {
  URGENT: "Urgente",
  NORMAL: "Normale",
  SCHEDULED: "Planifiée",
};

export function parseOfferStatus(value: string | null | undefined): Offer["status"] {
  return OFFER_TABS.find((tab) => tab.value === value)?.value ?? "PENDING";
}

export function parsePage(value: string | null | undefined): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 && page <= 1000 ? page : 1;
}

export const OFFERS_KEY = "technician-offers";
export const offersKey = (ownerId: string, status: string, page: number) => [OFFERS_KEY, ownerId, status, page] as const;
export const offersBffPath = (status: string, page: number) =>
  `/bff/technicien/propositions?statut=${status}${page > 1 ? `&page=${page}` : ""}`;

export const ASSIGNMENTS_KEY = "technician-assignments";
export const assignmentsKey = (ownerId: string) => [ASSIGNMENTS_KEY, ownerId] as const;
export const ASSIGNMENTS_BFF_PATH = "/bff/technicien/missions";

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

/** Nom de l'équipement : nom donné, sinon type et marque. */
export function equipmentName(equipment: EquipmentSnapshot): string {
  return (
    equipment.display_name ||
    equipment.equipment_type?.name ||
    equipment.custom_type_name ||
    "Équipement"
  );
}

export function urgencyText(urgency: Urgency, scheduledFor: string | null): string {
  return urgency === "SCHEDULED" && scheduledFor
    ? `Planifiée le ${dateTimeFormat.format(new Date(scheduledFor))}`
    : TECH_URGENCY_LABEL[urgency];
}

export type Arrival = {
  status: "NOT_ON_SITE" | "CHECKING" | "CONFIRMED";
  radius_m: number;
  required_minutes: number;
  on_site_since: string | null;
  confirms_at: string | null;
  arrived_at: string | null;
  confirmed_at: string | null;
  last_distance_m: number | null;
};

export type Assignment = {
  id: string;
  status: "ACTIVE" | "ENDED";
  assigned_at: string;
  travel_started_at: string | null;
  arrival: Arrival;
  service_request: {
    id: string;
    status: string;
    urgency: Urgency;
    scheduled_for: string | null;
    description: string;
    equipment: EquipmentSnapshot;
    place: Place;
    travel_fee_cents: number;
    currency: string;
    attachments: { id: string; original_name: string; mime_type: string; size_bytes: number }[];
  };
  allowed_actions: string[];
};

export type AssignmentsPage = { items: Assignment[]; total: number; fetchedAt: number };

// ------------------------------------------------------------------ rapport et devis (F15)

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
  decision_deadline: string;
  scheduling_deadline: string | null;
  chosen_slot: QuoteSlot | null;
  travel_fee_included: boolean | null;
  decided_at: string | null;
  allowed_actions: string[];
};

export const QUOTE_STATUS_LABEL: Record<Quote["status"], string> = {
  SUBMITTED: "Envoyé : en attente du choix du client",
  ACCEPTED: "Accepté : intervention immédiate",
  TO_SCHEDULE: "À planifier : le client choisit un créneau",
  SCHEDULED: "Planifié",
  REFUSED: "Refusé par le client",
  EXPIRED: "Expiré sans réponse",
  REOPENED: "Rouvert : proposez de nouveaux créneaux",
};

export const LINE_KIND_LABEL: Record<QuoteLineKind, string> = {
  PART: "Pièce",
  LABOR: "Main-d'œuvre",
  OTHER: "Autre",
};
