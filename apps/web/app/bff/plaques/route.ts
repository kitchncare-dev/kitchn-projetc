import { ApiUnavailableError, apiFetch, readApiError } from "@/lib/api/server";
import { readCustomerOrganization } from "@/lib/bff/organization";
import { NO_STORE, bffError, sessionLost } from "@/lib/bff/server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Lecture d'une plaque signalétique (F32, ADR 0030) : la photo est relayée à l'API, qui propose des champs sans rien
// enregistrer. Une route et non une action serveur : Next.js envoie les actions l'une après l'autre, et la lecture
// (jusqu'à deux minutes) retiendrait l'enregistrement de la fiche.

/** L'API attend 120 s le service de lecture. */
const TIMEOUT_MS = 130_000;

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return bffError(403, "Origine refusée", "forbidden");
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const organization = await readCustomerOrganization(accessToken, "equipment.manage");
    if (organization === null) return sessionLost();
    if (!organization) return bffError(404, "Aucune organisation cliente", "not_found");
    // La photo n'est reçue qu'une fois la personne reconnue
    const file = await request
      .formData()
      .then((form) => form.get("file"))
      .catch(() => null);
    if (!(file instanceof File) || file.size === 0) return bffError(422, "Photo illisible", "file_required");
    const body = new FormData();
    body.set("file", file, "plaque");
    const response = await apiFetch(`/v1/organizations/${encodeURIComponent(organization.id)}/equipment-plate-readings`, {
      method: "POST",
      accessToken,
      body,
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (response.status === 401) return sessionLost();
    if (!response.ok) {
      const { detail, code } = await readApiError(response);
      return bffError(response.status, detail ?? "Lecture impossible", code ?? "plate_reading_failed");
    }
    return Response.json(await response.json(), { headers: NO_STORE });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
