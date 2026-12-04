/** Arrivée du technicien sur place (R05) : règles pures, sans base. */

export type Coordinates = { latitude: number; longitude: number };

const EARTH_RADIUS_M = 6_371_008.8;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Distance à vol d'oiseau en mètres (haversine), arrondie au mètre : précise à quelques mètres sur 1 km. */
export function distanceMeters(from: Coordinates, to: Coordinates): number {
  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return Math.round(
    2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)),
  );
}

export type ArrivalRule = { radiusM: number; minutes: number };

export type ArrivalStep = {
  /** Début de la présence en cours dans le rayon (null : hors du rayon) */
  onSiteSince: Date | null;
  /** La présence dure depuis assez longtemps : arrivée acquise */
  confirmed: boolean;
};

/**
 * Nouvelle position reçue : une position hors du rayon interrompt la présence ; une position dans le rayon la
 * commence (ou la prolonge) ; l'arrivée est acquise quand une position dans le rayon arrive au moins `minutes`
 * après le début de la présence, sans position hors du rayon entre les deux (heure du serveur).
 */
export function nextArrivalStep(
  onSiteSince: Date | null,
  distanceM: number,
  rule: ArrivalRule,
  now: Date,
): ArrivalStep {
  if (distanceM > rule.radiusM) return { onSiteSince: null, confirmed: false };
  const since = onSiteSince ?? now;
  return {
    onSiteSince: since,
    confirmed: now.getTime() - since.getTime() >= rule.minutes * 60_000,
  };
}

export type ArrivalState = 'NOT_ON_SITE' | 'CHECKING' | 'CONFIRMED';

export function arrivalState(
  onSiteSince: Date | null,
  arrivalConfirmedAt: Date | null,
): ArrivalState {
  if (arrivalConfirmedAt) return 'CONFIRMED';
  return onSiteSince ? 'CHECKING' : 'NOT_ON_SITE';
}
