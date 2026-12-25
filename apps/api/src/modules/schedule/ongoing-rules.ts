// Étape d'une intervention en cours, vue du restaurateur (accueil R00) : code pur, sans base.

export const ONGOING_STEPS = [
  'TECHNICIAN_FOUND',
  'ON_THE_WAY',
  'ON_SITE',
  'DIAGNOSED',
  'QUOTE_TO_DECIDE',
  'SLOT_TO_CHOOSE',
  'AWAITING_TECHNICIAN',
  'REPAIR_ACCEPTED',
  'REPAIRING',
  'REPAIR_TO_START',
] as const;
export type OngoingStep = (typeof ONGOING_STEPS)[number];

export type OngoingState = {
  /** Date souhaitée d'une demande planifiée ; null sinon */
  scheduledFor: Date | null;
  travelStartedAt: Date | null;
  arrivalConfirmedAt: Date | null;
  diagnosed: boolean;
  quote: {
    status: string;
    decisionDeadline: Date;
    hasSlots: boolean;
    slotEndsAt: Date | null;
  } | null;
  repairStarted: boolean;
};

/**
 * Étape en cours, ou `null` si l'intervention n'a pas sa place dans « en cours » : rendez-vous à venir (déjà dans
 * le planning) ou devis clos (la demande est en train d'être clôturée).
 * `planningSince` : un rendez-vous antérieur n'est plus dans le planning.
 */
export function ongoingStep(
  state: OngoingState,
  now: Date,
  planningSince: Date,
): OngoingStep | null {
  if (state.repairStarted) return 'REPAIRING';
  const { quote } = state;
  if (quote)
    switch (quote.status) {
      case 'SUBMITTED':
        // Délai de choix écoulé : le worker passe le devis « à planifier » dans la minute
        if (quote.decisionDeadline > now) return 'QUOTE_TO_DECIDE';
        return quote.hasSlots ? 'SLOT_TO_CHOOSE' : 'AWAITING_TECHNICIAN';
      case 'TO_SCHEDULE':
        return quote.hasSlots ? 'SLOT_TO_CHOOSE' : 'AWAITING_TECHNICIAN';
      case 'REOPENED':
        return 'AWAITING_TECHNICIAN';
      case 'ACCEPTED':
        return 'REPAIR_ACCEPTED';
      case 'SCHEDULED':
        return quote.slotEndsAt && quote.slotEndsAt < now
          ? 'REPAIR_TO_START'
          : null;
      default:
        return null;
    }
  if (state.diagnosed) return 'DIAGNOSED';
  if (state.arrivalConfirmedAt) return 'ON_SITE';
  if (state.travelStartedAt) return 'ON_THE_WAY';
  if (state.scheduledFor && state.scheduledFor >= planningSince) return null;
  return 'TECHNICIAN_FOUND';
}

/** Étapes où le restaurateur doit choisir. */
export const stepNeedsDecision = (step: OngoingStep) =>
  step === 'QUOTE_TO_DECIDE' || step === 'SLOT_TO_CHOOSE';
