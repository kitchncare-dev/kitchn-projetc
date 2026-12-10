/** Règles de l'avis sur une intervention (F23), sans dépendance : testées seules. */

/** Note la plus basse et la plus haute (étoiles). */
export const MIN_RATING = 1;
export const MAX_RATING = 5;
/** Longueur maximale du commentaire (caractères). */
export const MAX_REVIEW_COMMENT_LENGTH = 1000;

/** Action permise : noter une seule fois une intervention clôturée, avec la permission request.review. */
export function reviewActions(
  completed: boolean,
  alreadyReviewed: boolean,
  canReview: boolean,
): string[] {
  return completed && !alreadyReviewed && canReview ? ['review'] : [];
}

/** Commentaire enregistré : espaces retirés, null s'il est vide. */
export function normalizeComment(
  comment: string | null | undefined,
): string | null {
  const text = comment?.trim();
  return text ? text : null;
}
