// Mini-carte du technicien (T00, T10) : propositions en attente et missions en cours autour de lui.
// Fond OpenFreeMap affiché par MapLibre GL (ADR 0015).

import type { Urgency } from "@/lib/customer/requests";

export type MissionMapPoint = {
  kind: "OFFER" | "ASSIGNMENT";
  /** Proposition (OFFER) ou affectation (ASSIGNMENT) */
  id: string;
  service_request_id: string;
  latitude: number;
  longitude: number;
  distance_km: number | null;
  /** Dans le rayon de la zone autour de zone_center (calculé par l'API) ; null sans rayon */
  in_zone: boolean | null;
  /** Montant perçu pour le déplacement (commission déduite), en centimes */
  technician_fee_cents: number | null;
  city: string;
  equipment: string;
  urgency: Urgency;
  scheduled_for: string | null;
  request_status: string | null;
};

export type MapCenter = { latitude: number; longitude: number; source: "POSITION" | "SERVICE_AREA" };

export type MissionMap = {
  /** Le technicien : sa position si elle est partagée, sinon son point de départ */
  center: MapCenter | null;
  /** Centre de la zone : sa position, ou son point de départ s'il y fixe la zone */
  zone_center: MapCenter | null;
  /** Point de départ de la zone (maison sur la carte) */
  start: MapCenter | null;
  radius_km: number | null;
  points: MissionMapPoint[];
  unlocated_count: number;
  fetchedAt: number;
};

export type MapPosition = { latitude: number; longitude: number };

/** Où placer la zone : autour de la position actuelle, ou fixée sur le point de départ. */
export type MapZone = "POSITION" | "START";

export const MISSION_MAP_KEY = "technician-mission-map";
export const missionMapKey = (ownerId: string) => [MISSION_MAP_KEY, ownerId] as const;

export function missionMapQuery(position: MapPosition | null, zone: MapZone): string {
  if (!position) return "";
  const query = new URLSearchParams({
    latitude: position.latitude.toFixed(5),
    longitude: position.longitude.toFixed(5),
  });
  if (zone === "START") query.set("zone", "START");
  return `?${query}`;
}

export const missionMapBffPath = (position: MapPosition | null, zone: MapZone) =>
  `/bff/technicien/carte${missionMapQuery(position, zone)}`;

export const parseMapZone = (value: string | null): MapZone => (value === "START" ? "START" : "POSITION");

/** Position lue dans l'adresse du BFF, ou `null` si absente ou invalide. */
export function parseMapPosition(latitude: string | null, longitude: string | null): MapPosition | null {
  if (latitude === null || longitude === null) return null;
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { latitude: lat, longitude: lng };
}

export const pointHref = (point: MissionMapPoint) =>
  point.kind === "OFFER" ? `/technicien/propositions/${point.id}` : `/technicien/affectations/${point.id}`;
