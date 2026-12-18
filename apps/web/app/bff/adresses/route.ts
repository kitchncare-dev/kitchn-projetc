import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { NO_STORE, bffError } from "@/lib/bff/server";
import { ADDRESS_MIN_CHARS } from "@/lib/address/types";

// Suggestions d'adresses pendant la saisie (?q=…), relayées depuis l'API. Sans session : les formulaires
// d'inscription s'en servent avant la création du compte. Réponse : { items: AddressSuggestion[] }.

export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 200);
  if (q.length < ADDRESS_MIN_CHARS) return Response.json({ items: [] }, { headers: NO_STORE });
  try {
    const response = await apiFetch(`/v1/addresses/suggestions?${new URLSearchParams({ q, limit: "5" })}`);
    if (!response.ok) return bffError(503, "Suggestions indisponibles", "unavailable");
    return Response.json(await response.json(), {
      // Une même saisie donne les mêmes adresses : le navigateur peut la garder un moment.
      headers: { "cache-control": "private, max-age=3600" },
    });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return bffError(503, "Suggestions indisponibles", "unavailable");
    throw cause;
  }
}
