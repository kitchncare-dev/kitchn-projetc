import type { Assignment } from "@/lib/technician/offers";

// Étape d'une mission, d'après l'état renvoyé par l'API (aucune règle décidée ici).

export function missionStep(assignment: Assignment): { label: string; action: boolean } {
  const { arrival, travel_started_at: travel, service_request: request } = assignment;
  if (request.status === "IN_PROGRESS" || arrival.status === "CONFIRMED") return { label: "Sur place : diagnostic et devis", action: true };
  if (arrival.status === "CHECKING") return { label: "Arrivée en cours de confirmation", action: false };
  if (travel) return { label: "En route", action: false };
  return { label: "À démarrer : indiquez votre départ", action: true };
}
