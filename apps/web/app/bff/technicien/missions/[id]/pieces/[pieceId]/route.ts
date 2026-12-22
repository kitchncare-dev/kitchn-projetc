import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { bffError, sessionLost, storedMediaResponse } from "@/lib/bff/server";
import { safeId } from "@/lib/customer/equipment-server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Pièce jointe d'une mission (T13) : l'API donne un lien temporaire (5 minutes), le BFF le relaie (lecteur de médias),
// ou redirige vers lui pour une vidéo (ADR 0026).

export async function GET(request: Request, { params }: RouteContext<"/bff/technicien/missions/[id]/pieces/[pieceId]">) {
  const { id, pieceId } = await params;
  const assignmentId = safeId(id);
  const attachmentId = safeId(pieceId);
  if (!assignmentId || !attachmentId) return bffError(404, "Pièce jointe introuvable", "not_found");
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    return await storedMediaResponse(
      request,
      `/v1/assignments/${assignmentId}/attachments/${attachmentId}/download`,
      accessToken,
      apiFetch,
      "Pièce jointe introuvable",
    );
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
