/** Règles pures de l'intervention (F16), testées sans base. */

export type ReplacedPart = {
  label: string;
  reference: string | null;
  quantity: number;
};

/** Photos actives au plus par intervention (limite technique, comme les 10 Mo par fichier). */
export const MAX_INTERVENTION_PHOTOS = 20;

/** Statuts du devis qui permettent de démarrer : immédiat (accepté) ou planifié (créneau choisi). */
export const STARTABLE_QUOTE_STATUSES = ['ACCEPTED', 'SCHEDULED'] as const;

/**
 * Clôture avec le seul rapport : sans devis, devis refusé ou expiré. Un devis en attente (envoyé, à planifier,
 * rouvert) ou accepté se termine d'abord (décision du restaurateur, ou intervention).
 */
export function canCloseWithReportOnly(quoteStatus: string | null): boolean {
  return (
    quoteStatus === null ||
    quoteStatus === 'REFUSED' ||
    quoteStatus === 'EXPIRED'
  );
}

/** Actions du technicien affecté sur une intervention. */
export function technicianActions(
  status: string,
  report: { workDone: string | null; backInService: boolean | null },
  photoCount: number,
): string[] {
  if (status !== 'STARTED') return [];
  const actions = ['save_report'];
  if (photoCount < MAX_INTERVENTION_PHOTOS) actions.push('add_photo');
  if (photoCount > 0) actions.push('remove_photo');
  if (report.workDone !== null && report.backInService !== null)
    actions.push('complete');
  return actions;
}

/** Pièces enregistrées (JSON) relues sans faire confiance au contenu. */
export function readParts(value: unknown): ReplacedPart[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (typeof item !== 'object' || item === null) return [];
    const { label, reference, quantity } = item as Record<string, unknown>;
    if (typeof label !== 'string' || typeof quantity !== 'number') return [];
    return [
      {
        label,
        reference: typeof reference === 'string' ? reference : null,
        quantity,
      },
    ];
  });
}

/** Pièces en une ligne pour l'historique de l'équipement (« 1 x Résistance (RS-3000) ; 2 x Joint »). */
export function partsSummary(parts: ReplacedPart[]): string | null {
  if (!parts.length) return null;
  return parts
    .map((part) => {
      const quantity = String(part.quantity).replace('.', ',');
      return `${quantity} x ${part.label}${part.reference ? ` (${part.reference})` : ''}`;
    })
    .join(' ; ');
}

/** Date du jour à Paris (AAAA-MM-JJ, minuit UTC) : date de l'entrée de l'historique. */
export function parisDay(now: Date): Date {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return new Date(`${day}T00:00:00.000Z`);
}

/** R22 : relance du technicien toutes les 3 h tant que l'intervention démarrée n'est pas terminée. */
export const REMINDER_EVERY_MS = 3 * 3_600_000;

/** Une relance est due 3 h après le démarrage, puis 3 h après la précédente. */
export function reminderDue(
  startedAt: Date,
  lastReminderAt: Date | null,
  now: Date,
): boolean {
  return (
    now.getTime() - (lastReminderAt ?? startedAt).getTime() >= REMINDER_EVERY_MS
  );
}
