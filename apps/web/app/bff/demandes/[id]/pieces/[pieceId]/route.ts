import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { bffError, sessionLost, storedMediaResponse } from "@/lib/bff/server";
import { safeId } from "@/lib/customer/equipment-server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Photo ou document joint à une demande (R03) : l'API donne un lien temporaire (5 minutes), le BFF le relaie (lecteur de médias),
// ou redirige vers lui pour une vidéo (ADR 0026).

export async function GET(request: Request, { params }: RouteContext<"/bff/demandes/[id]/pieces/[pieceId]">) {
  const { id, pieceId } = await params;
  const requestId = safeId(id);
  const attachmentId = safeId(pieceId);
  if (!requestId || !attachmentId) return bffError(404, "Pièce jointe introuvable", "not_found");
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    return await storedMediaResponse(
      request,
      `/v1/service-requests/${requestId}/attachments/${attachmentId}/download`,
      accessToken,
      apiFetch,
      "Pièce jointe introuvable",
    );
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
