import type { NextRequest } from "next/server";

import { bffRead } from "@/lib/bff/server";
import { parsePage, parseSearch } from "@/lib/customer/equipment";
import { fetchEquipmentPage } from "@/lib/customer/equipment-server";

// Lecture de la liste des équipements par le navigateur (R10, ADR 0013, section 2).

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return bffRead("equipment.read", (session, organization) =>
    fetchEquipmentPage(session.accessToken, organization.id, {
      establishmentId: params.get("etablissement") ?? undefined,
      libraryId: params.get("bibliotheque") ?? undefined,
      archived: params.get("archives") === "1",
      q: parseSearch(params.get("q")),
      page: parsePage(params.get("page")),
    }),
  );
}
