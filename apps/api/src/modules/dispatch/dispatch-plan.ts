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

/** Une vague dure au moins 10 min, même sans technicien : de nouveaux techniciens peuvent se libérer (2026-12-10). */
export const MIN_WAVE_MINUTES = 10;

/** La vague en cours a-t-elle atteint la zone d'un technicien ? (zone inconnue : oui) */
export function zoneReached(
  offerZone: DispatchZone | null,
  roundZone: DispatchZone,
): boolean {
  return (
    offerZone === null ||
    ZONE_ORDER.indexOf(offerZone) <= ZONE_ORDER.indexOf(roundZone)
  );
}

/** Part du technicien : frais de déplacement moins la commission de la plateforme, à l'euro près en centimes. */
export function technicianFee(
  feeCents: number,
  commissionPercent: number,
): number {
  return Math.round((feeCents * (100 - commissionPercent)) / 100);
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
  const minutes = (n: number) =>
    new Date(now.getTime() + Math.max(n, MIN_WAVE_MINUTES) * 60_000);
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
 * Notifier le technicien (2026-12-10) ? Tous les techniciens compatibles voient la demande dès l'envoi ; la vague
 * décide qui est prévenu : ceux de sa zone et des zones déjà passées, s'ils sont en ligne. Hors ligne : jamais
 * (ils la voient en ouvrant l'application et passent en ligne pour l'accepter).
 */
export function shouldNotify(
  online: boolean,
  offerZone: DispatchZone | null,
  roundZone: DispatchZone,
  favorite = false,
): boolean {
  // Favori du restaurateur (2026-12-18) : prévenu dès la première vague, quelle que soit sa zone
  return online && (favorite || zoneReached(offerZone, roundZone));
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

// --------------------------------------------------------------------------- planning (R08, R09, 2026-12-10)

/** Aucune intervention immédiate dans les 90 minutes qui précèdent une intervention planifiée (R09). */
export const SCHEDULED_BUFFER_MINUTES = 90;

const parisParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

/** Demi-journée (heure de Paris) : matin avant 13 h, après-midi ensuite. */
export function parisHalfDay(at: Date): string {
  const parts = Object.fromEntries(
    parisParts.formatToParts(at).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}:${Number(parts.hour) < 13 ? 'AM' : 'PM'}`;
}

/**
 * Le technicien peut-il prendre cette demande, vu ses interventions planifiées encore ouvertes (`planned` : leurs
 * débuts) ? Une demande planifiée : pas d'autre intervention planifiée sur la même demi-journée (R08, R09). Une
 * demande immédiate : pas dans les 90 minutes qui précèdent une intervention planifiée, ni tant qu'elle n'est pas
 * clôturée (R09).
 */
export function scheduleConflict(
  target: { urgency: string; scheduledFor: Date | null },
  planned: Date[],
  now: Date,
): boolean {
  if (target.urgency === 'SCHEDULED' && target.scheduledFor) {
    const slot = parisHalfDay(target.scheduledFor);
    return planned.some((start) => parisHalfDay(start) === slot);
  }
  return planned.some(
    (start) =>
      start.getTime() - SCHEDULED_BUFFER_MINUTES * 60_000 <= now.getTime(),
  );
}
