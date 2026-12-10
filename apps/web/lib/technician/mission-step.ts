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

export function missionStep(assignment: Assignment): { label: string; action: boolean } {
  const { arrival, travel_started_at: travel, service_request: request } = assignment;
  if (request.status === "IN_PROGRESS" || arrival.status === "CONFIRMED") return { label: "Sur place : diagnostic et devis", action: true };
  if (arrival.status === "CHECKING") return { label: "Arrivée en cours de confirmation", action: false };
  if (travel) return { label: "En route", action: false };
  if (isUpcoming(assignment)) return { label: "À venir", action: false };
  return { label: "À démarrer : indiquez votre départ", action: true };
}
