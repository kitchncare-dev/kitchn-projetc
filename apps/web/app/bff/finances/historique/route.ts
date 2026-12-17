import { bffRead } from "@/lib/bff/server";
import { fetchCustomerFinanceHistory } from "@/lib/finances/server";

// Historique des dépenses par mois, page par page (?before=AAAA-MM), lu seulement quand l'onglet est ouvert.

export async function GET(request: Request) {
  const before = new URL(request.url).searchParams.get("before");
  return bffRead("request.read", (session, organization) =>
    fetchCustomerFinanceHistory(session.accessToken, organization.id, before),
  );
}
