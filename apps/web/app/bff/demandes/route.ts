import type { NextRequest } from "next/server";

import { ApiUnavailableError } from "@/lib/api/server";
import { parsePage, parseStatus } from "@/lib/customer/requests";
import { fetchRequestsPage } from "@/lib/customer/requests-server";
import { getSessionContext } from "@/lib/session/context";
import { getFreshAccessToken } from "@/lib/session/cookies";
import { customerOrganization } from "@/lib/session/organizations";

// Lecture de la liste des demandes par le navigateur (ADR 0013, section 2). L'organisation vient de la
// session, jamais d'un paramètre ; le jeton reste dans le cookie. Aucune mise en cache HTTP.

const NO_STORE = { "cache-control": "private, no-store" };

function error(status: number, detail: string, code: string) {
  return Response.json({ detail, code }, { status, headers: NO_STORE });
}

export async function GET(request: NextRequest) {
  try {
    // Renouvelle la session si le jeton d'accès a expiré (le gestionnaire de route peut écrire les cookies).
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return error(401, "Session expirée", "session_lost");
    const session = await getSessionContext();
    if (!session) return error(401, "Session expirée", "session_lost");
    const organization = customerOrganization(session);
    if (!organization) return error(404, "Aucune organisation cliente", "not_found");
    if (!organization.permissions.includes("request.read"))
      return error(403, "Votre rôle ne donne pas accès aux demandes.", "forbidden");

    const params = request.nextUrl.searchParams;
    const page = await fetchRequestsPage(
      session.accessToken,
      organization.id,
      parseStatus(params.get("statut")),
      parsePage(params.get("page")),
    );
    if (!page) return error(401, "Session expirée", "session_lost");
    return Response.json(page, { headers: NO_STORE });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError)
      return error(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
