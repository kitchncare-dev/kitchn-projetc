import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { bffError, fileRefusal, sessionLost, relayStoredFile } from "@/lib/bff/server";
import { safeId } from "@/lib/customer/equipment-server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Photo de profil d'un technicien qui a servi l'organisation (R03, R30) : l'API donne un lien temporaire
// (5 minutes), le BFF le relaie (lecteur de médias).

export async function GET(_request: Request, { params }: RouteContext<"/bff/techniciens/[id]/photo">) {
  const technicianId = safeId((await params).id);
  if (!technicianId) return bffError(404, "Photo introuvable", "not_found");
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const response = await apiFetch(`/v1/technician-profiles/${technicianId}/photo`, { accessToken });
    if (response.status === 401) return sessionLost();
    if (!response.ok) return fileRefusal(response, "Photo introuvable");
    const { url } = (await response.json()) as { url: string };
    return relayStoredFile(url, "Photo introuvable");
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
