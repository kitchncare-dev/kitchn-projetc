// Profil d'activité du technicien (F11) : compétences, zone, disponibilités, absences et conditions pour
// recevoir des demandes. Types partagés entre le serveur et le navigateur.

export type ThermalClass = "HOT" | "COLD";

export type WeeklySlot = { weekday: number; start: string; end: string };

export type TimeOff = {
  id: string;
  starts_at: string;
  ends_at: string;
  reason: string | null;
  cancelled_at: string | null;
  created_at: string;
};

export type ServiceArea = {
  address_line1: string;
  address_line2: string | null;
  postal_code: string;
  city: string;
  department_code: string;
  radius_km: number;
  department_codes: string[];
  geocoded_at: string;
};

export type Coverage = {
  technician_profile_id: string;
  skills: {
    categories: { id: string; name: string; thermal_class: ThermalClass; is_active: boolean }[];
    equipment_types: { id: string; name: string; category_id: string; is_active: boolean }[];
  };
  service_area: ServiceArea | null;
  availability: { is_available: boolean; weekly_hours: WeeklySlot[]; time_zone: string };
  upcoming_time_off: TimeOff[];
  readiness: {
    can_operate: boolean;
    has_skills: boolean;
    has_service_area: boolean;
    is_available: boolean;
    receives_requests: boolean;
  };
  allowed_actions: string[];
};

/**
 * Statut en ligne (F14, 2026-12-10) : en ligne pendant ses horaires déclarés (`HOURS`, sauf pause), ou hors
 * horaires pendant 30 min après le bouton (`BUTTON`), prolongées par l'activité dans l'application.
 */
export type OnlineStatus = {
  online: boolean;
  source: "HOURS" | "BUTTON" | null;
  until: string | null;
  paused_until: string | null;
  changed_at: string | null;
};

export const WEEKDAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"] as const;
