/** Règles des devis (F15, R05, R08) : calculs et cycle de vie, sans base. */

export type QuoteStatusValue =
  | 'SUBMITTED'
  | 'ACCEPTED'
  | 'TO_SCHEDULE'
  | 'SCHEDULED'
  | 'REFUSED'
  | 'EXPIRED'
  | 'REOPENED';

export type LineInput = {
  quantity: number;
  unit_price_cents: number;
  vat_rate_bp: number;
};

/** Quantité en centièmes (2 décimales au plus, validées par le DTO), sans erreur d'arrondi binaire. */
export function hundredths(quantity: number): number {
  return Math.round(quantity * 100);
}

/** Total hors taxes d'une ligne, arrondi au centime. */
export function lineTotal(line: LineInput): number {
  return Math.round((hundredths(line.quantity) * line.unit_price_cents) / 100);
}

/** Totaux d'une version : TVA calculée ligne par ligne, arrondie au centime. */
export function quoteTotals(lines: LineInput[]): {
  subtotal_cents: number;
  vat_cents: number;
  total_cents: number;
} {
  let subtotal = 0;
  let vat = 0;
  for (const line of lines) {
    const total = lineTotal(line);
    subtotal += total;
    vat += Math.round((total * line.vat_rate_bp) / 10_000);
  }
  return {
    subtotal_cents: subtotal,
    vat_cents: vat,
    total_cents: subtotal + vat,
  };
}

export const MAX_SLOT_HOURS = 12;
export const MAX_SLOT_DAYS_AHEAD = 90;

/** Créneaux proposés : futurs, de 12 h au plus, dans les 90 jours, sans doublon. Renvoie un message d'erreur. */
export function slotsProblem(
  slots: { starts_at: Date; ends_at: Date }[],
  now: Date,
): string | null {
  const seen = new Set<number>();
  for (const slot of slots) {
    const start = slot.starts_at.getTime();
    const end = slot.ends_at.getTime();
    if (start <= now.getTime())
      return 'Un créneau doit commencer dans le futur';
    if (end <= start) return 'Un créneau doit finir après son début';
    if (end - start > MAX_SLOT_HOURS * 3_600_000)
      return `Un créneau dure ${MAX_SLOT_HOURS} h au plus`;
    if (start - now.getTime() > MAX_SLOT_DAYS_AHEAD * 86_400_000)
      return `Un créneau commence dans les ${MAX_SLOT_DAYS_AHEAD} jours`;
    if (seen.has(start)) return 'Deux créneaux commencent à la même heure';
    seen.add(start);
  }
  return null;
}

export type DeadlineState = {
  status: QuoteStatusValue;
  decisionDeadline: Date;
  schedulingDeadline: Date | null;
};

export type DeadlineStep = {
  from: QuoteStatusValue;
  to: 'TO_SCHEDULE' | 'EXPIRED';
  /** Délai de planification posé par le passage à « à planifier » */
  schedulingDeadline: Date | null;
};

/**
 * Délais écoulés (R05) : sans choix dans le délai, le devis passe « à planifier » ; le délai de planification
 * court alors depuis la fin du délai de choix. À planifier sans créneau choisi ni refus dans ce délai : expiré.
 */
export function deadlineSteps(
  quote: DeadlineState,
  schedulingHours: number,
  now: Date,
): DeadlineStep[] {
  const steps: DeadlineStep[] = [];
  let status = quote.status;
  let schedulingDeadline = quote.schedulingDeadline;
  if (status === 'SUBMITTED' && now >= quote.decisionDeadline) {
    schedulingDeadline = new Date(
      quote.decisionDeadline.getTime() + schedulingHours * 3_600_000,
    );
    steps.push({ from: status, to: 'TO_SCHEDULE', schedulingDeadline });
    status = 'TO_SCHEDULE';
  }
  if (
    status === 'TO_SCHEDULE' &&
    schedulingDeadline !== null &&
    now >= schedulingDeadline
  ) {
    steps.push({ from: status, to: 'EXPIRED', schedulingDeadline });
    status = 'EXPIRED';
  }
  return steps;
}

/** Actions du restaurateur selon le statut (délais déjà appliqués). */
export function customerActions(
  status: QuoteStatusValue,
  immediateAvailable: boolean,
  hasSlots = true,
): string[] {
  switch (status) {
    case 'SUBMITTED':
      return immediateAvailable
        ? ['accept', 'schedule', 'refuse']
        : ['schedule', 'refuse'];
    case 'TO_SCHEDULE':
      // Le restaurateur peut toujours proposer son créneau, ou en changer tant que le technicien n'a pas répondu
      return hasSlots
        ? ['choose_slot', 'propose_slot', 'refuse']
        : ['propose_slot', 'refuse'];
    default:
      return [];
  }
}

/** Actions du technicien affecté sur son devis. */
export function technicianActions(
  status: QuoteStatusValue,
  hasSlots = true,
  customerSlot: 'none' | 'pending' | 'past' = 'none',
): string[] {
  if (status === 'REOPENED') return ['revise'];
  // Créneau proposé par le restaurateur : l'accepter (s'il n'est pas passé) ou en proposer d'autres
  if (status === 'TO_SCHEDULE' && customerSlot !== 'none')
    return customerSlot === 'pending'
      ? ['accept_slot', 'propose_slots']
      : ['propose_slots'];
  // À planifier sans créneau (réparation proposée tout de suite) : le technicien propose ses créneaux
  if (status === 'TO_SCHEDULE' && !hasSlots) return ['propose_slots'];
  return [];
}
