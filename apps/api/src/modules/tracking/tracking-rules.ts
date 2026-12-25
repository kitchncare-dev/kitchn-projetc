// Suivi léger d'une demande (R03) : empreinte de ce qui change l'écran, et rythme de relecture conseillé. Code pur.

export const TRACKING_PACES = ['SEARCH', 'ACTIVE', 'IDLE', 'FINAL'] as const;
export type TrackingPace = (typeof TRACKING_PACES)[number];

export type TrackingState = {
  status: string;
  /** Actions permises à la personne : elles dépendent aussi de l'heure (technicien en retard) */
  actions: string[];
  priceIncreaseStatus: string | null;
  scheduledFor: Date | null;
  round: { number: number; endsAt: Date } | null;
  assignment: {
    id: string;
    travelStartedAt: Date | null;
    arrivedAt: Date | null;
    diagnosisId: string | null;
    quote: { status: string; version: number } | null;
    intervention: { startedAt: Date; completedAt: Date | null } | null;
  } | null;
};

/** Un départ prévu dans plus d'une heure n'a pas à être guetté. */
const SOON_MS = 3_600_000;

/** Texte court, différent dès que l'écran doit être relu. Opaque pour le front. */
export function trackingFingerprint(state: TrackingState): string {
  const { assignment, round } = state;
  return [
    state.status,
    state.actions.join(','),
    state.priceIncreaseStatus,
    round && `${round.number}:${round.endsAt.getTime()}`,
    assignment?.id,
    assignment?.travelStartedAt?.getTime(),
    assignment?.arrivedAt?.getTime(),
    assignment?.diagnosisId,
    assignment?.quote &&
      `${assignment.quote.status}:${assignment.quote.version}`,
    assignment?.intervention?.startedAt.getTime(),
    assignment?.intervention?.completedAt?.getTime(),
  ]
    .map((part) => part ?? '')
    .join('|');
}

/**
 * Rythme conseillé : SEARCH (recherche), ACTIVE (un changement est attendu d'une minute à l'autre), IDLE (rien
 * d'imminent : rendez-vous plus tard, réparation en cours), FINAL (plus rien ne change).
 */
export function trackingPace(state: TrackingState, now: Date): TrackingPace {
  if (state.status === 'SUBMITTED') return 'SEARCH';
  if (['DRAFT', 'COMPLETED', 'CANCELLED'].includes(state.status))
    return 'FINAL';
  const { assignment } = state;
  if (!assignment || assignment.intervention) return 'IDLE';
  if (
    assignment.quote &&
    ['TO_SCHEDULE', 'SCHEDULED'].includes(assignment.quote.status)
  )
    return 'IDLE';
  if (
    !assignment.travelStartedAt &&
    !assignment.arrivedAt &&
    state.scheduledFor &&
    state.scheduledFor.getTime() - now.getTime() > SOON_MS
  )
    return 'IDLE';
  return 'ACTIVE';
}
