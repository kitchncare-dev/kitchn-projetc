import { ApiUnavailableError, apiFetch } from "@/lib/api/server";

// Synchronisation des pièces (F31, R28) : point d'entrée public pour le logiciel de stock d'un CHR ou un outil
// d'automatisation, qui s'authentifie avec son jeton (Authorization: Bearer kitchn_sp_…). Le BFF relaie tel quel à
// l'API, dont l'adresse n'est jamais montrée (ADR 0004) ; l'API vérifie le jeton et limite les appels.

const MAX_BODY_BYTES = 100 * 1024;

const error = (status: number, detail: string, code: string) =>
  Response.json({ detail, code }, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer "))
    return error(401, "Jeton de synchronisation invalide ou révoqué", "invalid_sync_token");
  const body = await request.text();
  if (new TextEncoder().encode(body).length > MAX_BODY_BYTES)
    return error(413, "Requête ou fichier trop volumineux", "payload_too_large");
  try {
    const response = await apiFetch("/v1/spare-parts/sync", {
      method: "POST",
      body,
      headers: { authorization, "content-type": "application/json" },
      signal: AbortSignal.timeout(30_000),
    });
    const headers = new Headers({
      "content-type": response.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store",
    });
    const retryAfter = response.headers.get("retry-after");
    if (retryAfter) headers.set("retry-after", retryAfter);
    return new Response(await response.text(), { status: response.status, headers });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError)
      return error(503, "Le service ne répond pas pour le moment. Réessayez dans quelques minutes.", "unavailable");
    throw cause;
  }
}
