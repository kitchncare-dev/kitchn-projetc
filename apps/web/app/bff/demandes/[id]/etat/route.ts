import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { NO_STORE, bffError, sessionLost } from "@/lib/bff/server";
import { safeId } from "@/lib/customer/equipment-server";
import type { Tracking } from "@/lib/customer/tracking";
import { getFreshAccessToken } from "@/lib/session/cookies";

// État court d'une demande (R03), relu périodiquement par le navigateur : une empreinte calculée par l'API (si elle
// change, la page est relue), le nombre de messages non lus et le rythme de relecture. Un seul appel à l'API.

const GONE: Tracking = { status: "GONE", fingerprint: "GONE", unread_count: 0, pace: "FINAL" };

export async function GET(_request: Request, { params }: RouteContext<"/bff/demandes/[id]/etat">) {
  const id = safeId((await params).id);
  if (!id) return Response.json(GONE, { headers: NO_STORE });
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const response = await apiFetch(`/v1/service-requests/${id}/tracking`, { accessToken });
    if (response.status === 401) return sessionLost();
    if (response.status === 404) return Response.json(GONE, { headers: NO_STORE });
    if (!response.ok) return bffError(503, "État de la demande indisponible pour le moment.", "unavailable");
    return Response.json(await response.json(), { headers: NO_STORE });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError)
      return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
