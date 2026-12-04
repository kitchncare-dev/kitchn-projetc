import type {
  DispatchSetting,
  DispatchZone,
  ServiceRequestUrgency,
} from '../../generated/prisma/client.js';

/** Ordre des vagues : A (proche), B, C (tous les techniciens qui couvrent l'adresse). */
export const ZONE_ORDER: DispatchZone[] = ['A', 'B', 'C'];

/** Zone d'un technicien selon sa distance (km) ; distance inconnue (adresse non géocodée) : C. */
export function zoneForDistance(
  distanceKm: number | null,
  settings: Pick<DispatchSetting, 'zoneAKm' | 'zoneBKm'>,
): DispatchZone {
  if (distanceKm === null) return 'C';
  if (distanceKm <= settings.zoneAKm) return 'A';
  if (distanceKm <= settings.zoneBKm) return 'B';
  return 'C';
}

/** Zone de la vague suivante, ou null après C (fin de la recherche). */
export function nextZone(zone: DispatchZone): DispatchZone | null {
  return ZONE_ORDER[ZONE_ORDER.indexOf(zone) + 1] ?? null;
}

/**
 * Fin d'une vague. Planifiée : la recherche vise à finir `scheduledCutoffHours` avant le créneau ; près de cette
 * limite (ou au-delà), les vagues prennent la durée d'une vague urgente.
 */
export function waveEnd(
  now: Date,
  urgency: ServiceRequestUrgency,
  scheduledFor: Date | null,
  settings: Pick<
    DispatchSetting,
    | 'urgentWaveMinutes'
    | 'normalWaveMinutes'
    | 'scheduledWaveMinutes'
    | 'scheduledCutoffHours'
  >,
): Date {
  const minutes = (n: number) => new Date(now.getTime() + n * 60_000);
  if (urgency === 'URGENT') return minutes(settings.urgentWaveMinutes);
  if (urgency === 'NORMAL') return minutes(settings.normalWaveMinutes);
  const full = minutes(settings.scheduledWaveMinutes);
  const shortest = minutes(settings.urgentWaveMinutes);
  if (!scheduledFor) return full;
  const deadline = new Date(
    scheduledFor.getTime() - settings.scheduledCutoffHours * 3_600_000,
  );
  const capped = deadline < full ? deadline : full;
  return capped > shortest ? capped : shortest;
}

/**
 * Notifier le technicien ? En ligne : toujours. Hors ligne : seulement une demande urgente qui n'a pas trouvé de
 * technicien (à partir de la vague C, ou relancée plus chère).
 */
export function shouldNotify(
  online: boolean,
  urgency: ServiceRequestUrgency,
  zone: DispatchZone,
  priceIncreased: boolean,
): boolean {
  if (online) return true;
  return urgency === 'URGENT' && (zone === 'C' || priceIncreased);
}

/**
 * Proposer la relance plus chère ? Demande urgente, deux vagues sans réponse : au lancement de la vague C
 * (première recherche, sans hausse déjà proposée).
 */
export function shouldProposeIncrease(
  urgency: ServiceRequestUrgency,
  zone: DispatchZone,
  priceIncreased: boolean,
  alreadyProposed: boolean,
): boolean {
  return (
    urgency === 'URGENT' && zone === 'C' && !priceIncreased && !alreadyProposed
  );
}
