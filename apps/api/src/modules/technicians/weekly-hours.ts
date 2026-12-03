/** Créneau hebdomadaire (heure de Paris) : jour ISO (lundi = 1 … dimanche = 7), début et fin « HH:MM ». */
export interface WeeklySlot {
  weekday: number;
  start: string;
  end: string;
}

/** Au plus 3 créneaux par jour. */
export const MAX_WEEKLY_SLOTS = 21;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;

const minutes = (time: string): number =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/**
 * Vérifie et trie les horaires habituels : heures valides (fin jusqu'à 24:00), début avant fin, pas de
 * chevauchement dans une même journée. Renvoie la liste triée, ou les messages d'erreur.
 */
export function normalizeWeeklyHours(
  slots: readonly WeeklySlot[],
): { slots: WeeklySlot[] } | { errors: string[] } {
  const errors: string[] = [];
  if (slots.length > MAX_WEEKLY_SLOTS)
    errors.push(`Au plus ${MAX_WEEKLY_SLOTS} créneaux`);
  slots.forEach((slot, index) => {
    if (!Number.isInteger(slot.weekday) || slot.weekday < 1 || slot.weekday > 7)
      errors.push(
        `Créneau ${index + 1} : jour entre 1 (lundi) et 7 (dimanche)`,
      );
    if (
      !TIME.test(slot.start) ||
      slot.start === '24:00' ||
      !TIME.test(slot.end)
    )
      errors.push(`Créneau ${index + 1} : heures au format HH:MM`);
    else if (minutes(slot.start) >= minutes(slot.end))
      errors.push(`Créneau ${index + 1} : le début doit précéder la fin`);
  });
  if (errors.length > 0) return { errors };

  const sorted = [...slots]
    .map(({ weekday, start, end }) => ({ weekday, start, end }))
    .sort(
      (a, b) => a.weekday - b.weekday || minutes(a.start) - minutes(b.start),
    );
  for (let index = 1; index < sorted.length; index++) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    if (
      previous.weekday === current.weekday &&
      minutes(current.start) < minutes(previous.end)
    )
      errors.push(
        `Créneaux qui se chevauchent le jour ${current.weekday} (${previous.start}-${previous.end} et ${current.start}-${current.end})`,
      );
  }
  return errors.length > 0 ? { errors } : { slots: sorted };
}
