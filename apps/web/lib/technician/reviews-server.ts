import "server-only";

import { apiFetch } from "@/lib/api/server";
import { REVIEWS_PAGE_SIZE, type ReceivedReview, type ReceivedReviewsPage } from "@/lib/technician/reviews";

// Lectures des avis reçus (F23) ; `null` si l'API répond 401.

/** Avis de la mission ; `undefined` si la lecture échoue (le bloc ne s'affiche pas). */
export async function fetchAssignmentReview(
  accessToken: string,
  assignmentId: string,
): Promise<{ review: ReceivedReview | null } | null | undefined> {
  try {
    const response = await apiFetch(`/v1/assignments/${encodeURIComponent(assignmentId)}/review`, { accessToken });
    if (response.status === 401) return null;
    if (!response.ok) return undefined;
    return (await response.json()) as { review: ReceivedReview | null };
  } catch {
    return undefined;
  }
}

export async function fetchReceivedReviews(accessToken: string, page: number): Promise<ReceivedReviewsPage | null> {
  const query = new URLSearchParams({
    limit: String(REVIEWS_PAGE_SIZE),
    offset: String((page - 1) * REVIEWS_PAGE_SIZE),
  });
  const response = await apiFetch(`/v1/me/reviews?${query}`, { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Avis indisponibles");
  return (await response.json()) as ReceivedReviewsPage;
}
