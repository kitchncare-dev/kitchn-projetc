import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { bffError, fileRefusal, sessionLost, relayStoredFile } from "@/lib/bff/server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Photo de profil de la personne connectée (dossier technicien, sinon compte) : l'API donne un lien temporaire (5 minutes), le navigateur y
// est renvoyé.

export async function GET() {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const response = await apiFetch("/v1/me/photo", { accessToken });
    if (response.status === 401) return sessionLost();
    if (!response.ok) return fileRefusal(response, "Photo introuvable");
    const { url } = (await response.json()) as { url: string };
    return relayStoredFile(url, "Photo introuvable");
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
