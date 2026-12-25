import type { NextRequest } from "next/server";

import { bffRead } from "@/lib/bff/server";
import { parsePage, parseView } from "@/lib/customer/requests";
import { fetchRequestsPage } from "@/lib/customer/requests-server";

// Lecture de la liste des demandes par le navigateur (ADR 0013, section 2). L'organisation vient de la
// session, jamais d'un paramètre ; le jeton reste dans le cookie. Aucune mise en cache HTTP.

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return bffRead("request.read", (session, organization) =>
    fetchRequestsPage(session.accessToken, organization.id, parseView(params.get("vue")), parsePage(params.get("page"))),
  );
}
