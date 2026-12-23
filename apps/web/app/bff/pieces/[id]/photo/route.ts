import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { bffError, fileRefusal, sessionLost, relayStoredFile } from "@/lib/bff/server";
import { safeId } from "@/lib/customer/equipment-server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Photo d'une pièce détachée (F31) : l'API donne un lien temporaire (5 minutes), le BFF le relaie.

export async function GET(_request: Request, { params }: RouteContext<"/bff/pieces/[id]/photo">) {
  const partId = safeId((await params).id);
  if (!partId) return bffError(404, "Photo introuvable", "not_found");
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const response = await apiFetch(`/v1/spare-parts/${partId}/photo`, { accessToken });
    if (response.status === 401) return sessionLost();
    if (!response.ok) return fileRefusal(response, "Photo introuvable");
    const { url } = (await response.json()) as { url: string };
    return relayStoredFile(url, "Photo introuvable");
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
