// Suivi d'une demande (R03) : types de la fiche renvoyée par l'API et libellés du restaurateur.
// L'API décide de tout (statuts, délais, montants, actions permises) ; rien n'est déduit ici.

import type { StoredMedia } from "@/lib/media";
import type { Quote } from "@/lib/quote";
import type { ServiceRequestSummary } from "@/lib/customer/requests";

export type ServiceRequestDetail = ServiceRequestSummary & {
  description: string;
  created_by: { id: string; first_name: string; last_name: string };
  cancelled_at: string | null;
  cancel_reason: string | null;
  attachments: ({ id: string; size_bytes: number; created_at: string } & StoredMedia)[];
  travel_fee_cents: number | null;
  currency: string | null;
  price_increase: {
    status: "PROPOSED" | "ACCEPTED" | "DECLINED";
    percent: number;
    new_travel_fee_cents: number | null;
  } | null;
  assignment: {
    id: string;
    assigned_at: string;
    technician: { id: string; first_name: string; last_name: string };
    travel_started_at: string | null;
    arrived_at: string | null;
    /** R24 : arrivée prévue (trajet estimé + marge) et retard ; l'annulation est alors sans frais */
    expected_arrival_at?: string | null;
    late_since?: string | null;
  } | null;
  dispatch: { round: number; zone: string; price_increased: boolean; round_started_at: string; round_ends_at: string } | null;
};

export type StatusHistoryEntry = {
  id: string;
  from_status: string | null;
  to_status: string;
  reason: string | null;
  occurred_at: string;
};

/** Statut du devis, vu par le restaurateur. */
export const CUSTOMER_QUOTE_STATUS: Record<Quote["status"], string> = {
  SUBMITTED: "À décider",
  ACCEPTED: "Accepté : réparation immédiate",
  TO_SCHEDULE: "À planifier",
  SCHEDULED: "Planifié",
  REFUSED: "Refusé",
  EXPIRED: "Expiré",
  REOPENED: "Rouvert : nouvelle version attendue",
};

/** « Prénom N. » : le nom complet du technicien n'est jamais affiché. */
export function technicianName(technician: { first_name: string; last_name: string }): string {
  const initial = technician.last_name.trim().charAt(0);
  return initial ? `${technician.first_name} ${initial.toUpperCase()}.` : technician.first_name;
}
