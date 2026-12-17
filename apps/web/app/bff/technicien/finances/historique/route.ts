import { bffSessionRead } from "@/lib/bff/server";
import { fetchTechnicianFinanceHistory } from "@/lib/finances/server";

// Historique des recettes par mois, page par page (?before=AAAA-MM), lu seulement quand l'onglet est ouvert.

export async function GET(request: Request) {
  const before = new URL(request.url).searchParams.get("before");
  return bffSessionRead((session) => fetchTechnicianFinanceHistory(session.accessToken, before));
}
