import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { NO_STORE, bffError, sessionLost } from "@/lib/bff/server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Flux temps réel (ADR 0027) : relaie tel quel le flux SSE de l'API, avec le jeton du cookie. Le navigateur ne voit
// ni le jeton ni l'adresse de l'API. 204 : pas de temps réel pour l'instant, le navigateur garde ses relevés.

const CONNECT_TIMEOUT_MS = 10_000;

export async function GET(request: Request) {
  const accessToken = await getFreshAccessToken();
  if (!accessToken) return sessionLost();
  // Le délai ne vaut que pour l'ouverture ; ensuite, l'API ferme elle-même le flux au bout de 4 à 5 minutes
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CONNECT_TIMEOUT_MS);
  request.signal.addEventListener("abort", () => controller.abort());
  try {
    const upstream = await apiFetch("/v1/me/events", {
      accessToken,
      signal: controller.signal,
      headers: { accept: "text/event-stream" },
    });
    if (upstream.status === 401) return sessionLost();
    if (upstream.status !== 200 || !upstream.body) {
      // Raison du refus, lisible dans l'onglet Réseau : off (éteint), redis (injoignable), full (instance pleine)
      const reason = upstream.headers.get("x-realtime") ?? `api-${upstream.status}`;
      return new Response(null, { status: 204, headers: { ...NO_STORE, "x-realtime": reason } });
    }
    return new Response(upstream.body, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store, no-transform",
        "x-accel-buffering": "no",
      },
    });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError)
      return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  } finally {
    clearTimeout(timer);
  }
}
