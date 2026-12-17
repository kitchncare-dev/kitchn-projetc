/** Mois comptable des pages finance : du 1er à 0 h (heure de Paris) au 1er du mois suivant. */
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Décalage de Paris par rapport à UTC (en minutes) à un instant donné : +60 l'hiver, +120 l'été. */
function parisOffsetMinutes(at: Date): number {
  const name = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris',
    timeZoneName: 'longOffset',
  })
    .formatToParts(at)
    .find((part) => part.type === 'timeZoneName')?.value;
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name ?? '');
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

/** Minuit, heure de Paris, du jour donné (année, mois 1-12, jour). */
function parisMidnight(year: number, month: number, day: number): Date {
  const utc = Date.UTC(year, month - 1, day);
  // Deux passes : le décalage dépend de l'instant (changement d'heure)
  let at = new Date(utc - parisOffsetMinutes(new Date(utc)) * 60_000);
  at = new Date(utc - parisOffsetMinutes(at) * 60_000);
  return at;
}

/** Mois en cours à Paris, au format AAAA-MM. */
export function currentParisMonth(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

export function isFinanceMonth(value: string): boolean {
  return MONTH.test(value);
}

/** Mois précédent, au format AAAA-MM. */
export function previousMonth(month: string): string {
  const [year, m] = month.split('-').map(Number);
  return m === 1
    ? `${year - 1}-12`
    : `${year}-${String(m - 1).padStart(2, '0')}`;
}

/** Bornes [début, fin[ du mois, en heure de Paris. */
export function monthRange(month: string): { from: Date; to: Date } {
  const match = MONTH.exec(month);
  if (!match) throw new Error(`Mois invalide : ${month}`);
  const year = Number(match[1]);
  const m = Number(match[2]);
  return {
    from: parisMidnight(year, m, 1),
    to:
      m === 12 ? parisMidnight(year + 1, 1, 1) : parisMidnight(year, m + 1, 1),
  };
}
