/** Règles de l'avis sur une intervention (F23), sans dépendance : testées seules. */

/** Note la plus basse et la plus haute (étoiles). */
export const MIN_RATING = 1;
export const MAX_RATING = 5;
/** Longueur maximale du commentaire et du motif de signalement (caractères). */
export const MAX_REVIEW_COMMENT_LENGTH = 1000;
/** Délai pour noter après la clôture (décision du propriétaire, 2026-12-10). */
export const REVIEW_PERIOD_MS = 7 * 24 * 60 * 60_000;

/** Fin du délai pour noter : une semaine après la clôture. */
export function reviewDeadline(completedAt: Date): Date {
  return new Date(completedAt.getTime() + REVIEW_PERIOD_MS);
}

/**
 * Action permise au restaurateur : noter une seule fois, dans la semaine qui suit la clôture, s'il est le
 * créateur de la demande et a la permission request.review.
 */
export function reviewActions(input: {
  completedAt: Date | null;
  alreadyReviewed: boolean;
  isCreator: boolean;
  canReview: boolean;
  now: Date;
}): string[] {
  const { completedAt, alreadyReviewed, isCreator, canReview, now } = input;
  return completedAt &&
    now < reviewDeadline(completedAt) &&
    !alreadyReviewed &&
    isCreator &&
    canReview
    ? ['review']
    : [];
}

/** Texte facultatif enregistré : espaces retirés, null s'il est vide. */
export function normalizeComment(
  comment: string | null | undefined,
): string | null {
  const text = comment?.trim();
  return text ? text : null;
}
