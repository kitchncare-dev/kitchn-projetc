// Propositions (T10, T11, F14) et missions (T12, T13) du technicien : types et clés partagés entre le serveur et le
// navigateur. Les montants arrivent en centimes ; aucun calcul de prix n'est fait ici.

import type { StoredMedia } from "@/lib/media";
import type { Urgency } from "@/lib/customer/requests";
import { dateTimeFormat, type Quote } from "@/lib/quote";

export {
  LINE_KIND_LABEL,
  dateTimeFormat,
  formatCents,
  type Diagnosis,
  type Quote,
  type QuoteLine,
  type QuoteLineKind,
  type QuoteSlot,
} from "@/lib/quote";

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
  /** Type de lieu (restaurant, cantine, dark kitchen…), visible dès la proposition. */
  kind?: string | null;
  city: string;
  postal_code: string;
  name: string | null;
  address_line1: string | null;
  address_line2: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  access_instructions: string | null;
  /** Mission (T13) : le restaurateur a joint une photo pour trouver le lieu. */
  has_access_photo?: boolean;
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
  /** Ce que perçoit le technicien (frais moins la commission de la plateforme) */
  technician_fee_cents: number;
  currency: string;
  zone: string;
  price_increased: boolean;
  offered_at: string;
  responded_at: string | null;
  /** Proposition acceptée : fiche de mission (en cours ou terminée) */
  assignment_id: string | null;
  allowed_actions: string[];
};

export type OffersPage = { items: Offer[]; total: number; fetchedAt: number };

/** Onglets de la liste : `undefined` = en attente (choix par défaut de l'API). */
export const OFFER_TABS: { value: Offer["status"]; label: string }[] = [
  { value: "PENDING", label: "En attente" },
  { value: "ACCEPTED", label: "Acceptées" },
  { value: "DECLINED", label: "Déclinées" },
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

/** Nom de l'équipement : nom donné, sinon type et marque. */
export function equipmentName(equipment: EquipmentSnapshot): string {
  return (
    equipment.display_name ||
    equipment.equipment_type?.name ||
    equipment.custom_type_name ||
    "Équipement"
  );
}

/** Adresse postale sur une ligne, pour l'afficher ou ouvrir un itinéraire. */
export function placeAddress(place: Place): string {
  return [place.address_line1, place.address_line2, `${place.postal_code ?? ""} ${place.city ?? ""}`.trim()].filter(Boolean).join(", ");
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
  /** Arrivée validée par la présence sur place ou par le code du client */
  method: "PRESENCE" | "CODE" | null;
  last_distance_m: number | null;
};

/** Intervention planifiée pas encore démarrée : 10 minutes sur place permettent de démarrer sans code. */
export type ScheduledStart = {
  status: "NOT_ON_SITE" | "CHECKING" | "CONFIRMED";
  on_site_since: string | null;
  confirms_at: string | null;
  confirmed_at: string | null;
};

/** Code de démarrage donné par le client : 4 chiffres. */
export const START_CODE_LENGTH = 4;

export type Assignment = {
  id: string;
  status: "ACTIVE" | "ENDED";
  assigned_at: string;
  travel_started_at: string | null;
  arrival: Arrival;
  /** R24 : arrivée prévue, retard, réponse attendue à « toujours en route ? » */
  lateness?: { expected_arrival_at: string | null; late_since: string | null; reply_before: string | null };
  scheduled_start: ScheduledStart | null;
  service_request: {
    id: string;
    status: string;
    urgency: Urgency;
    scheduled_for: string | null;
    description: string;
    equipment: EquipmentSnapshot;
    place: Place;
    travel_fee_cents: number;
    /** Ce que perçoit le technicien pour le déplacement */
    technician_fee_cents: number | null;
    currency: string;
    attachments: ({ id: string; size_bytes: number } & StoredMedia)[];
  };
  allowed_actions: string[];
};

export type AssignmentsPage = { items: Assignment[]; total: number; fetchedAt: number };

export const QUOTE_STATUS_LABEL: Record<Quote["status"], string> = {
  SUBMITTED: "Envoyé : en attente du choix du client",
  ACCEPTED: "Accepté : intervention immédiate",
  TO_SCHEDULE: "À planifier : le client choisit un créneau",
  SCHEDULED: "Planifié",
  REFUSED: "Refusé par le client",
  EXPIRED: "Expiré sans réponse",
  REOPENED: "Rouvert : proposez de nouveaux créneaux",
};


/** Mission terminée (historique, F16) : résumé de la demande seulement, sans contact ni consignes d'accès. */
export type MissionHistoryItem = {
  id: string;
  service_request_id: string;
  assigned_at: string;
  completed_at: string;
  technician_fee_cents: number | null;
  outcome: "INTERVENTION" | "REPORT_ONLY";
  equipment_name: string;
  description: string;
  place: {
    name: string | null;
    /** Type de lieu (restaurant, cantine…), absent des réponses plus anciennes. */
    kind?: string | null;
    address_line1: string | null;
    address_line2: string | null;
    postal_code: string;
    city: string;
  };
};

export type MissionHistoryPage = { items: MissionHistoryItem[]; total: number };

export const HISTORY_PAGE_SIZE = 20;

export const OUTCOME_LABEL: Record<MissionHistoryItem["outcome"], string> = {
  INTERVENTION: "Réparation faite",
  REPORT_ONLY: "Clôturée avec le rapport",
};
