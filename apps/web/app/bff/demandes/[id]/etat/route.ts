import { ApiUnavailableError } from "@/lib/api/server";
import { fetchRequest, fetchRequestQuote } from "@/lib/customer/request-detail-server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// État d'une demande (R03), relu par le navigateur toutes les quelques secondes : une empreinte courte de ce qui
// change l'affichage (statut, actions permises, hausse des frais, technicien, vague, devis). Si elle change, la
// page est relue. Le jeton reste dans le cookie ; aucune mise en cache HTTP.

const NO_STORE = { "cache-control": "private, no-store" };

function error(status: number, detail: string, code: string) {
  return Response.json({ detail, code }, { status, headers: NO_STORE });
}

export async function GET(_request: Request, { params }: RouteContext<"/bff/demandes/[id]/etat">) {
  const { id } = await params;
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return error(401, "Session expirée", "session_lost");
    const request = await fetchRequest(accessToken, id);
    if (request === null) return error(401, "Session expirée", "session_lost");
    if (request === undefined) return Response.json({ status: "GONE", fingerprint: "GONE" }, { headers: NO_STORE });
    // Le devis n'existe qu'une fois le technicien sur place : on ne le lit qu'à partir de là.
    const quote = request.assignment?.arrived_at ? await fetchRequestQuote(accessToken, id) : undefined;
    const fingerprint = [
      request.status,
      request.allowed_actions.join(","),
      request.price_increase?.status ?? "",
      request.assignment?.id ?? "",
      request.assignment?.travel_started_at ?? "",
      request.assignment?.arrived_at ?? "",
      request.dispatch ? `${request.dispatch.round}:${request.dispatch.round_ends_at}` : "",
      quote ? `${quote.status}:${quote.version.number}` : "",
    ].join("|");
    return Response.json({ status: request.status, fingerprint }, { headers: NO_STORE });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError)
      return error(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
