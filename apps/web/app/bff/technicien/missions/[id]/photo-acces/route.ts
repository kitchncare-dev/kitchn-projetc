import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { NO_STORE, bffError, sessionLost } from "@/lib/bff/server";
import { safeId } from "@/lib/customer/equipment-server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Photo d'accès d'une mission (T13) : l'API donne un lien temporaire (5 minutes), le navigateur y est renvoyé.

export async function GET(_request: Request, { params }: RouteContext<"/bff/technicien/missions/[id]/photo-acces">) {
  const assignmentId = safeId((await params).id);
  if (!assignmentId) return bffError(404, "Photo introuvable", "not_found");
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const response = await apiFetch(`/v1/assignments/${assignmentId}/access-photo`, { accessToken });
    if (response.status === 401) return sessionLost();
    if (!response.ok) return bffError(404, "Photo introuvable", "not_found");
    const { url } = (await response.json()) as { url: string };
    if (!/^https:\/\//.test(url)) return bffError(404, "Photo introuvable", "not_found");
    return new Response(null, { status: 302, headers: { ...NO_STORE, location: url } });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
