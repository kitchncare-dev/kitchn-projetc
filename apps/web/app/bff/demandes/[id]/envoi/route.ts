import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { NO_STORE, bffError, sessionLost } from "@/lib/bff/server";
import { idempotency } from "@/lib/customer/action-failure";
import { safeId } from "@/lib/customer/equipment-server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Envoi d'une demande aux techniciens quand le restaurateur quitte l'écran de recherche pendant le délai
// d'annulation (R02) : la page part, une action serveur ne survivrait pas. Le navigateur appelle cette route avec
// `fetch(..., { keepalive: true })` et la même clé Idempotency-Key que l'envoi normal : jamais d'envoi double.
// Même origine seulement (cookies SameSite=Lax, contrôlé aussi ici) ; l'API décide si la demande peut partir.

const KEY = /^[A-Za-z0-9:_-]{8,200}$/;

export async function POST(request: Request, { params }: RouteContext<"/bff/demandes/[id]/envoi">) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return bffError(403, "Origine refusée", "forbidden");
  const { id } = await params;
  const requestId = safeId(id);
  const key = request.headers.get("idempotency-key");
  if (!requestId) return bffError(404, "Demande introuvable", "not_found");
  if (!key || !KEY.test(key)) return bffError(400, "Clé d'idempotence absente", "idempotency_key_required");
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const response = await apiFetch(`/v1/service-requests/${requestId}/submit`, {
      method: "POST",
      accessToken,
      headers: idempotency(key),
    });
    if (response.status === 401) return sessionLost();
    if (!response.ok) return bffError(response.status, "Demande non envoyée", "submit_failed");
    return new Response(null, { status: 204, headers: NO_STORE });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
