import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { NO_STORE, bffError, sessionLost } from "@/lib/bff/server";
import { safeId } from "@/lib/customer/equipment-server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Justificatif d'un technicien (A21) : l'API vérifie la permission et donne un lien temporaire, le navigateur y
// est renvoyé. Sans droit, la même réponse qu'un justificatif inconnu.

export async function GET(_request: Request, { params }: RouteContext<"/bff/admin/justificatifs/[id]">) {
  const safe = safeId((await params).id);
  if (!safe) return bffError(404, "Document introuvable", "not_found");
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const response = await apiFetch(`/v1/admin/technician-documents/${safe}/download`, { accessToken });
    if (response.status === 401) return sessionLost();
    if (!response.ok) return bffError(404, "Document introuvable", "not_found");
    const { url } = (await response.json()) as { url: string };
    if (!/^https:\/\//.test(url)) return bffError(404, "Document introuvable", "not_found");
    return new Response(null, { status: 302, headers: { ...NO_STORE, location: url } });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
