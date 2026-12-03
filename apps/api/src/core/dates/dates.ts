import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../errors/api-exceptions.js';

/** Précision d'une date approximative (convention du modèle de données). */
export type DatePrecision = 'DAY' | 'MONTH' | 'YEAR';

const invalid = (detail: string, code: string) =>
  new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, detail, code);

/** Date AAAA-MM-JJ réelle (pas de 30 février), à minuit UTC. */
export function parseDate(value: string, field: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw invalid(`${field} n’est pas une date valide`, 'invalid_date');
  }
  return date;
}

/** Date approximative : le 1er du mois (MONTH) ou le 1er janvier (YEAR). */
export function truncateDate(date: Date, precision: DatePrecision): Date {
  if (precision === 'DAY') return date;
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      precision === 'YEAR' ? 0 : date.getUTCMonth(),
      1,
    ),
  );
}

export function formatDate(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}
