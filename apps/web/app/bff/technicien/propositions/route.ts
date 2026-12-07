import type { NextRequest } from "next/server";

import { bffSessionRead } from "@/lib/bff/server";
import { parseOfferStatus, parsePage } from "@/lib/technician/offers";
import { fetchOffersPage } from "@/lib/technician/offers-server";

// Lecture des propositions du technicien par le navigateur (T10, ADR 0013, section 2).

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return bffSessionRead((session) =>
    fetchOffersPage(session.accessToken, parseOfferStatus(params.get("statut")), parsePage(params.get("page"))),
  );
}
