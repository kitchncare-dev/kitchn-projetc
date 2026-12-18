import "server-only";

import { apiFetch } from "@/lib/api/server";
import {
  REQUESTS_PAGE_SIZE,
  type RequestsPage,
  type RequestsView,
  type ServiceRequestSummary,
  viewQuery,
} from "@/lib/customer/requests";

/** Une page des demandes de l'organisation (API) ; `null` si l'API répond 401. */
export async function fetchRequestsPage(
  accessToken: string,
  organizationId: string,
  view: RequestsView,
  page: number,
): Promise<RequestsPage | null> {
  const query = new URLSearchParams({
    limit: String(REQUESTS_PAGE_SIZE),
    offset: String((page - 1) * REQUESTS_PAGE_SIZE),
    ...viewQuery(view),
  });
  const base = `/v1/organizations/${encodeURIComponent(organizationId)}`;
  const [response, reviewable] = await Promise.all([
    apiFetch(`${base}/service-requests?${query}`, { accessToken }),
    view === "cloturees" ? fetchReviewable(accessToken, base) : Promise.resolve(undefined),
  ]);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Demandes indisponibles");
  const body = (await response.json()) as { items: ServiceRequestSummary[]; total: number };
  return { items: body.items, total: body.total, reviewable, fetchedAt: Date.now() };
}

/** Demandes que l'utilisateur peut encore noter ; vide si l'API ne répond pas (le bouton « Noter » manque alors). */
async function fetchReviewable(accessToken: string, base: string): Promise<Record<string, string>> {
  try {
    const response = await apiFetch(`${base}/reviewable-requests`, { accessToken });
    if (!response.ok) return {};
    const body = (await response.json()) as { items: { service_request_id: string; deadline: string }[] };
    return Object.fromEntries(body.items.map((item) => [item.service_request_id, item.deadline]));
  } catch {
    return {};
  }
}
