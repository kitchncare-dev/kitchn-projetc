// Mini-carte du technicien (T00, T10) : propositions en attente et missions en cours autour de lui.
// Aucun fond de carte (pas de fournisseur choisi, ADR 0009 « Reporté ») : un radar dessiné, le technicien au centre.

import type { Urgency } from "@/lib/customer/requests";

export type MissionMapPoint = {
  kind: "OFFER" | "ASSIGNMENT";
  /** Proposition (OFFER) ou affectation (ASSIGNMENT) */
  id: string;
  service_request_id: string;
  latitude: number;
  longitude: number;
  distance_km: number | null;
  city: string;
  equipment: string;
  urgency: Urgency;
  scheduled_for: string | null;
  request_status: string | null;
};

export type MissionMap = {
  center: { latitude: number; longitude: number; source: "POSITION" | "SERVICE_AREA" } | null;
  radius_km: number | null;
  points: MissionMapPoint[];
  unlocated_count: number;
  fetchedAt: number;
};

export type MapPosition = { latitude: number; longitude: number };

export const MISSION_MAP_KEY = "technician-mission-map";
export const missionMapKey = (ownerId: string) => [MISSION_MAP_KEY, ownerId] as const;

export function missionMapBffPath(position: MapPosition | null): string {
  if (!position) return "/bff/technicien/carte";
  const query = new URLSearchParams({
    latitude: position.latitude.toFixed(5),
    longitude: position.longitude.toFixed(5),
  });
  return `/bff/technicien/carte?${query}`;
}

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

/** Échelle du radar en km : le rayon de la zone, élargi pour contenir le point le plus loin (arrondi lisible). */
export function mapScaleKm(map: Pick<MissionMap, "radius_km" | "points">): number {
  const farthest = Math.max(0, ...map.points.map((point) => point.distance_km ?? 0));
  const wanted = Math.max(map.radius_km ?? 0, farthest * 1.1, 2);
  const steps = [3, 5, 10, 15, 20, 30, 50, 75, 100, 150, 200, 300];
  return steps.find((step) => step >= wanted) ?? Math.ceil(wanted / 100) * 100;
}

const KM_PER_DEGREE_LAT = 110.574;
const KM_PER_DEGREE_LNG = 111.32;

/**
 * Position du point dans le radar, en fraction du rayon (−1 à 1 ; nord en haut). Projection plane locale : juste à
 * quelques centaines de mètres près sur 100 km, assez pour situer une mission. Au-delà de l'échelle : posé au bord.
 */
export function projectPoint(center: MapPosition, point: MapPosition, scaleKm: number) {
  const x = ((point.longitude - center.longitude) * KM_PER_DEGREE_LNG * Math.cos((center.latitude * Math.PI) / 180)) / scaleKm;
  const y = ((point.latitude - center.latitude) * KM_PER_DEGREE_LAT) / scaleKm;
  const length = Math.hypot(x, y);
  const outside = length > 1;
  const factor = outside ? 1 / length : 1;
  return { x: x * factor, y: -y * factor, outside };
}
