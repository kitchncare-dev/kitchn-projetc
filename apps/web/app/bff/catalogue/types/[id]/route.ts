import { apiFetch } from "@/lib/api/server";
import { bffError, bffRead } from "@/lib/bff/server";
import { safeId } from "@/lib/customer/equipment-server";

// Détail d'un type du catalogue (R11) : caractéristiques attendues, gardées dans le cache client pour
// pouvoir ajouter un équipement hors ligne.

export async function GET(_request: Request, { params }: RouteContext<"/bff/catalogue/types/[id]">) {
  const id = safeId((await params).id);
  if (!id) return bffError(404, "Type inconnu", "not_found");
  return bffRead(null, async (session) => {
    const response = await apiFetch(`/v1/catalog/equipment-types/${id}`, {
      accessToken: session.accessToken,
    });
    if (response.status === 401) return null;
    if (!response.ok) throw new Error("Type indisponible");
    return (await response.json()) as unknown;
  });
}
