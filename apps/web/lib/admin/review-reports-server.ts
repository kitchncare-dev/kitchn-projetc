import "server-only";

import { REVIEW_REPORTS_PAGE_SIZE, type AdminReviewReport } from "@/lib/admin/review-reports";
import { apiFetch } from "@/lib/api/server";

// Lecture des signalements d'avis. `null` : session perdue (401) ; `undefined` : refusé.

export async function fetchReviewReports(
  accessToken: string,
  status: "OPEN" | "RESOLVED",
  page: number,
): Promise<{ items: AdminReviewReport[]; total: number } | null | undefined> {
  const params = new URLSearchParams({
    status,
    limit: String(REVIEW_REPORTS_PAGE_SIZE),
    offset: String((page - 1) * REVIEW_REPORTS_PAGE_SIZE),
  });
  const response = await apiFetch(`/v1/admin/review-reports?${params}`, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 403) return undefined;
  if (!response.ok) throw new Error("Administration indisponible");
  return (await response.json()) as { items: AdminReviewReport[]; total: number };
}
