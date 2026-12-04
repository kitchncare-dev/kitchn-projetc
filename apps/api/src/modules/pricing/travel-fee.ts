import type {
  ServiceRequestUrgency,
  TravelFeeSetting,
} from '../../generated/prisma/client.js';

/** Zones tarifaires (décision du propriétaire, 2026-12-04). */
export const TRAVEL_ZONES = [
  'PARIS',
  'INNER_SUBURBS',
  'OUTER_SUBURBS',
] as const;
export type TravelZone = (typeof TRAVEL_ZONES)[number];

/** Départements de chaque zone : Paris ; petite couronne ; grande couronne. Hors de ces zones : non desservi. */
export const ZONE_DEPARTMENTS: Record<TravelZone, string[]> = {
  PARIS: ['75'],
  INNER_SUBURBS: ['92', '93', '94'],
  OUTER_SUBURBS: ['77', '78', '91', '95'],
};

/** Zone d'une adresse française d'après son code postal, ou null si elle n'est pas desservie. */
export function zoneOf(
  postalCode: string,
  countryCode: string,
): TravelZone | null {
  if (countryCode !== 'FR') return null;
  const department = postalCode.trim().slice(0, 2);
  for (const zone of TRAVEL_ZONES)
    if (ZONE_DEPARTMENTS[zone].includes(department)) return zone;
  return null;
}

export function zoneCoefficient(
  settings: TravelFeeSetting,
  zone: TravelZone,
): number {
  return {
    PARIS: settings.parisCoefficient,
    INNER_SUBURBS: settings.innerSuburbsCoefficient,
    OUTER_SUBURBS: settings.outerSuburbsCoefficient,
  }[zone];
}

export function urgencyCoefficient(
  settings: TravelFeeSetting,
  urgency: ServiceRequestUrgency,
): number {
  return {
    URGENT: settings.urgentCoefficient,
    NORMAL: settings.normalCoefficient,
    SCHEDULED: settings.scheduledCoefficient,
  }[urgency];
}

/** Détail d'un calcul, figé dans la demande à l'envoi (pricing_snapshot). */
export interface TravelFeeQuote {
  settings_version: number;
  zone: TravelZone;
  urgency: ServiceRequestUrgency;
  base_cents: number;
  zone_coefficient: number;
  urgency_coefficient: number;
  min_cents: number;
  max_cents: number;
  travel_fee_cents: number;
  currency: string;
}

/**
 * Frais = base x coefficient de zone x coefficient d'urgence (coefficients en %), arrondi à l'euro le plus proche,
 * puis borné entre min et max.
 */
export function computeTravelFee(
  settings: TravelFeeSetting,
  zone: TravelZone,
  urgency: ServiceRequestUrgency,
): TravelFeeQuote {
  const zoneCoef = zoneCoefficient(settings, zone);
  const urgencyCoef = urgencyCoefficient(settings, urgency);
  const raw = (settings.baseCents * zoneCoef * urgencyCoef) / 10_000;
  const rounded = Math.round(raw / 100) * 100;
  const fee = Math.min(settings.maxCents, Math.max(settings.minCents, rounded));
  return {
    settings_version: settings.version,
    zone,
    urgency,
    base_cents: settings.baseCents,
    zone_coefficient: zoneCoef,
    urgency_coefficient: urgencyCoef,
    min_cents: settings.minCents,
    max_cents: settings.maxCents,
    travel_fee_cents: fee,
    currency: settings.currency,
  };
}
