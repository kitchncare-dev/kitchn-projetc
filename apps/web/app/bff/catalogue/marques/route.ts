import type { NextRequest } from "next/server";

import { apiFetch } from "@/lib/api/server";
import { bffRead } from "@/lib/bff/server";
import { safeId } from "@/lib/customer/equipment-server";

// Suggestions de marques à la saisie (R11), éventuellement pour un type de produit.

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const query = new URLSearchParams({ limit: "8" });
  const q = (params.get("q") ?? "").trim().slice(0, 100);
  if (q) query.set("q", q);
  const typeId = safeId(params.get("type"));
  if (typeId) query.set("equipment_type_id", typeId);
  return bffRead(null, async (session) => {
    const response = await apiFetch(`/v1/catalog/brands?${query}`, { accessToken: session.accessToken });
    if (response.status === 401) return null;
    if (!response.ok) throw new Error("Marques indisponibles");
    return (await response.json()) as unknown;
  });
}
