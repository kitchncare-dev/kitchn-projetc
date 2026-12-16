import type { NextRequest } from "next/server";

import { bffError, bffSessionRead } from "@/lib/bff/server";
import { parseMapPosition, parseMapZone } from "@/lib/technician/mission-map";
import { fetchMissionMap } from "@/lib/technician/offers-server";

// Mini-carte du technicien lue par le navigateur (T00, T10, ADR 0013, section 2), centrée sur sa position si elle est donnée,
// la zone autour de cette position ou fixée sur le point de départ (zone=START).

class NoProfile extends Error {}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const position = parseMapPosition(params.get("latitude"), params.get("longitude"));
  const zone = parseMapZone(params.get("zone"));
  try {
    return await bffSessionRead(async (session) => {
      const map = await fetchMissionMap(session.accessToken, position, zone);
      if (map === undefined) throw new NoProfile();
      return map;
    });
  } catch (cause) {
    if (cause instanceof NoProfile) return bffError(404, "Dossier technicien introuvable", "technician_profile_not_found");
    throw cause;
  }
}
