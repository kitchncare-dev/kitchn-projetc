import "server-only";

import { apiFetch } from "@/lib/api/server";
import {
  REQUESTS_PAGE_SIZE,
  type RequestsPage,
  type ServiceRequestSummary,
} from "@/lib/customer/requests";

/** Une page des demandes de l'organisation (API) ; `null` si l'API répond 401. */
export async function fetchRequestsPage(
  accessToken: string,
  organizationId: string,
  status: string | undefined,
  page: number,
): Promise<RequestsPage | null> {
  const query = new URLSearchParams({
    limit: String(REQUESTS_PAGE_SIZE),
    offset: String((page - 1) * REQUESTS_PAGE_SIZE),
  });
  if (status) query.set("status", status);
  const response = await apiFetch(
    `/v1/organizations/${encodeURIComponent(organizationId)}/service-requests?${query}`,
    { accessToken },
  );
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Demandes indisponibles");
  const body = (await response.json()) as { items: ServiceRequestSummary[]; total: number };
  return { items: body.items, total: body.total, fetchedAt: Date.now() };
}
