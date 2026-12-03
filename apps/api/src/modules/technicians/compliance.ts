import type { TechnicianDocumentType } from '../../generated/prisma/client.js';

/** R20 (2026-12-03) : prévenir 3 semaines avant l'expiration d'un justificatif exigé. */
export const EXPIRY_WARNING_DAYS = 21;
/** R20 : après l'expiration d'un justificatif exigé, le compte reste actif ce délai, puis il est bloqué. */
export const EXPIRY_GRACE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Conformité d'un technicien accepté, calculée chaque fois (pas de tâche planifiée nécessaire) :
 * - OK : justificatifs exigés valides ;
 * - EXPIRING_SOON : un justificatif exigé expire dans moins de 3 semaines (à prévenir, F12) ;
 * - GRACE_PERIOD : un justificatif exigé a expiré il y a moins de 7 jours (compte encore actif) ;
 * - BLOCKED : expiré depuis plus de 7 jours : suspension temporaire, aucune demande ni intervention,
 *   levée dès qu'un justificatif valide est déposé ;
 * - MISSING_DOCUMENTS : un type exigé n'a aucun justificatif (type ajouté depuis l'acceptation, justificatif
 *   refusé…) : signalé, sans blocage automatique (l'administration décide).
 * Les justificatifs facultatifs n'entrent pas en compte.
 */
export type ComplianceStatus =
  'OK' | 'EXPIRING_SOON' | 'GRACE_PERIOD' | 'BLOCKED' | 'MISSING_DOCUMENTS';

export interface Compliance {
  status: ComplianceStatus;
  /** Prochaine échéance : expiration à venir, ou date du blocage en période de grâce, ou début du blocage */
  deadline: Date | null;
  /** Codes des types exigés concernés */
  document_types: string[];
}

interface DocumentLike {
  documentTypeId: string;
  status: string;
  expiresOn: Date | null;
}

const SEVERITY: Record<ComplianceStatus, number> = {
  OK: 0,
  EXPIRING_SOON: 1,
  MISSING_DOCUMENTS: 2,
  GRACE_PERIOD: 3,
  BLOCKED: 4,
};

export function computeCompliance(
  documents: DocumentLike[],
  types: TechnicianDocumentType[],
  today: Date,
): Compliance {
  let worst: Compliance = { status: 'OK', deadline: null, document_types: [] };
  const consider = (
    status: ComplianceStatus,
    deadline: Date | null,
    code: string,
  ) => {
    if (SEVERITY[status] > SEVERITY[worst.status]) {
      worst = { status, deadline, document_types: [code] };
    } else if (status === worst.status && status !== 'OK') {
      worst.document_types.push(code);
      if (deadline && (!worst.deadline || deadline < worst.deadline))
        worst.deadline = deadline;
    }
  };
  for (const type of types) {
    if (!type.isActive || !type.isRequired) continue;
    const candidates = documents.filter(
      (document) =>
        document.documentTypeId === type.id && document.status !== 'REJECTED',
    );
    if (candidates.length === 0) {
      consider('MISSING_DOCUMENTS', null, type.code);
      continue;
    }
    // Le justificatif qui couvre le plus longtemps (sans date d'expiration : toujours valable)
    if (candidates.some((document) => document.expiresOn === null)) continue;
    const latest = candidates
      .map((document) => document.expiresOn as Date)
      .reduce((a, b) => (a > b ? a : b));
    const blockedFrom = new Date(
      latest.getTime() + (EXPIRY_GRACE_DAYS + 1) * DAY_MS,
    );
    if (latest >= today) {
      if (latest.getTime() - today.getTime() <= EXPIRY_WARNING_DAYS * DAY_MS)
        consider('EXPIRING_SOON', latest, type.code);
    } else if (today < blockedFrom) {
      consider('GRACE_PERIOD', blockedFrom, type.code);
    } else {
      consider('BLOCKED', blockedFrom, type.code);
    }
  }
  return worst;
}

/** Un justificatif expire bientôt (dans les 3 semaines). */
export function expiresSoon(expiresOn: Date | null, today: Date): boolean {
  return (
    expiresOn !== null &&
    expiresOn >= today &&
    expiresOn.getTime() - today.getTime() <= EXPIRY_WARNING_DAYS * DAY_MS
  );
}

/** Étape d'échéance d'un justificatif exigé, pour les alertes (F12) : une alerte par étape et par échéance. */
export type DeadlineStage = 'expiring_soon' | 'expired' | 'blocked';

/**
 * R20 : dans les 3 semaines avant l'expiration (expiring_soon), pendant les 7 jours de grâce (expired), puis
 * au-delà (blocked) ; null si l'échéance est encore lointaine. Mêmes bornes que computeCompliance.
 */
export function deadlineStage(
  expiresOn: Date,
  today: Date,
): DeadlineStage | null {
  if (expiresOn >= today)
    return expiresOn.getTime() - today.getTime() <= EXPIRY_WARNING_DAYS * DAY_MS
      ? 'expiring_soon'
      : null;
  const blockedFrom = new Date(
    expiresOn.getTime() + (EXPIRY_GRACE_DAYS + 1) * DAY_MS,
  );
  return today < blockedFrom ? 'expired' : 'blocked';
}
