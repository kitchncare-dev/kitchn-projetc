import type { StatusTone } from "@/components/ui/status";
import type { Assignment } from "@/lib/technician/offers";

// Étape d'une mission, d'après l'état renvoyé par l'API (aucune règle décidée ici).

const parisDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" });

/**
 * Intervention planifiée pour un jour à venir et pas encore commencée : l'accueil la range à part des missions
 * en cours. Le jour même, elle redevient une mission à démarrer.
 */
export function isUpcoming(assignment: Assignment, now: Date = new Date()): boolean {
  const { arrival, travel_started_at: travel, scheduled_start: start, service_request: request } = assignment;
  if (request.urgency !== "SCHEDULED" || !request.scheduled_for) return false;
  if (travel || arrival.status !== "NOT_ON_SITE" || request.status === "IN_PROGRESS") return false;
  if (start && start.status !== "NOT_ON_SITE") return false;
  return parisDay.format(new Date(request.scheduled_for)) > parisDay.format(now);
}

/** `tone` : sens du voyant ; `todo` quand le prochain geste revient au technicien. */
export type MissionStep = { label: string; tone: StatusTone };

export function missionStep(assignment: Assignment): MissionStep {
  const { arrival, travel_started_at: travel, service_request: request } = assignment;
  if (request.status === "IN_PROGRESS" || arrival.status === "CONFIRMED") return { label: "Sur place : diagnostic et devis", tone: "todo" };
  if (arrival.status === "CHECKING") return { label: "Arrivée en cours de confirmation", tone: "wait" };
  if (travel) return { label: "En route", tone: "progress" };
  if (isUpcoming(assignment)) return { label: "À venir", tone: "off" };
  return { label: "À démarrer : indiquez votre départ", tone: "todo" };
}

/** Ordre d'affichage : la mission la plus engagée d'abord (sur place, en route, puis à démarrer). */
export function byProgress(a: Assignment, b: Assignment): number {
  const rank = ({ arrival, travel_started_at: travel, service_request: request }: Assignment) =>
    request.status === "IN_PROGRESS" || arrival.status === "CONFIRMED" ? 0 : travel || arrival.status === "CHECKING" ? 1 : 2;
  return rank(a) - rank(b);
}
