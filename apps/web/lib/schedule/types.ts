// Planning (F18, F21) : rendez-vous à venir, côté restaurateur et côté technicien. Types, clés de cache et formats
// partagés entre le serveur et le navigateur ; l'ordre et le périmètre viennent de l'API.

import type { TimeOff, WeeklySlot } from "@/lib/technician/coverage";

export type ScheduleItem = {
  /** INTERVENTION : demande planifiée (date souhaitée) ; REPAIR : réparation au créneau choisi sur le devis */
  kind: "INTERVENTION" | "REPAIR";
  starts_at: string;
  ends_at: string | null;
  service_request_id: string;
  assignment_id: string | null;
  equipment_name: string;
  establishment_name: string;
  city: string;
};

/** Disponibilités du technicien montrées dans son calendrier (F11, F21). */
export type ScheduleAvailability = {
  weekly_hours: WeeklySlot[];
  time_off: TimeOff[];
  can_edit: boolean;
};

/** `availability` : technicien seulement ; `null` si elles n'ont pas pu être lues (les rendez-vous restent affichés). */
export type SchedulePage = { items: ScheduleItem[]; fetchedAt: number; availability?: ScheduleAvailability | null };

export type ScheduleSide = "customer" | "technician";

export const SCHEDULE_BFF_PATH: Record<ScheduleSide, string> = {
  customer: "/bff/planning",
  technician: "/bff/technicien/planning",
};

export const scheduleKey = (side: ScheduleSide, ownerId: string) => ["schedule", side, ownerId] as const;

export const CALENDAR_PATH: Record<ScheduleSide, string> = {
  customer: "/planning",
  technician: "/technicien/planning",
};

export const KIND_LABEL: Record<ScheduleItem["kind"], string> = {
  INTERVENTION: "Intervention planifiée",
  REPAIR: "Réparation",
};

/** Lien d'un rendez-vous : le suivi de la demande (restaurateur) ou la mission (technicien). */
export function itemHref(side: ScheduleSide, item: ScheduleItem): string {
  if (side === "technician" && item.assignment_id) return `/technicien/affectations/${item.assignment_id}`;
  return `/demandes/${item.service_request_id}`;
}

const TIME_ZONE = "Europe/Paris";
const dayKeyFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });
const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
export const longDayFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: TIME_ZONE,
});

/** Jour à Paris (AAAA-MM-JJ). */
export const dayKey = (date: Date | string) => dayKeyFormat.format(new Date(date));

/** « 9:00 – 11:00 », ou l'heure seule pour une demande planifiée. */
export function timeRange(item: ScheduleItem): string {
  const start = timeFormat.format(new Date(item.starts_at));
  return item.ends_at ? `${start} – ${timeFormat.format(new Date(item.ends_at))}` : start;
}

/** « Aujourd'hui », « Demain » ou le jour en toutes lettres. */
export function dayLabel(key: string, now = new Date()): string {
  if (key === dayKey(now)) return "Aujourd'hui";
  if (key === dayKey(new Date(now.getTime() + 86_400_000))) return "Demain";
  const label = longDayFormat.format(new Date(`${key}T12:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Rendez-vous regroupés par jour, dans l'ordre de l'API. */
export function groupByDay(items: ScheduleItem[]): [string, ScheduleItem[]][] {
  const days = new Map<string, ScheduleItem[]>();
  for (const item of items) {
    const key = dayKey(item.starts_at);
    days.set(key, [...(days.get(key) ?? []), item]);
  }
  return [...days.entries()];
}
