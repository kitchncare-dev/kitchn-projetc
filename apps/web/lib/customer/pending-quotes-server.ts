import "server-only";

import { fetchRequestQuote } from "@/lib/customer/request-detail-server";
import type { ServiceRequestSummary } from "@/lib/customer/requests";
import { type PendingQuote, quoteChoice } from "@/lib/quote";

/**
 * Devis en attente d'un choix, parmi ces demandes : la liste de l'API ne les donne pas, chaque devis est donc lu. Un
 * devis n'existe qu'une fois le technicien affecté. Un complément : sans réponse, la demande garde son statut.
 */
export async function fetchPendingQuotes(accessToken: string, requests: ServiceRequestSummary[]): Promise<PendingQuote[]> {
  const candidates = requests.filter((request) => request.status === "ASSIGNED" || request.status === "IN_PROGRESS");
  const found = await Promise.all(
    candidates.map(async (request): Promise<PendingQuote | null> => {
      const quote = await fetchRequestQuote(accessToken, request.id).catch(() => undefined);
      const kind = quote ? quoteChoice(quote) : null;
      if (!quote || !kind) return null;
      return {
        requestId: request.id,
        kind,
        totalCents: quote.version.total_cents,
        currency: quote.version.currency,
        deadline: kind === "decide" ? quote.decision_deadline : quote.scheduling_deadline,
      };
    }),
  );
  return found.filter((quote) => quote !== null);
}
