import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { bffError, fileRefusal, sessionLost, relayStoredFile } from "@/lib/bff/server";
import { safeId } from "@/lib/customer/equipment-server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Document d'un équipement (R12) : l'API donne un lien temporaire, le BFF le relaie (lecteur de médias).

export async function GET(_request: Request, { params }: RouteContext<"/bff/equipements/[id]/documents/[documentId]">) {
  const { documentId } = await params;
  const safe = safeId(documentId);
  if (!safe) return bffError(404, "Document introuvable", "not_found");
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const response = await apiFetch(
      `/v1/equipment-documents/${safe}/download`,
      { accessToken },
    );
    if (response.status === 401) return sessionLost();
    if (!response.ok) return fileRefusal(response, "Document introuvable");
    const { url } = (await response.json()) as { url: string };
    return relayStoredFile(url, "Document introuvable", { immutable: true });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
