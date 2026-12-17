import { bffRead } from "@/lib/bff/server";
import { fetchCustomerFinanceOperations } from "@/lib/finances/server";

// Opérations du mois, 20 par page (?month=AAAA-MM&offset=n), lues seulement quand l'onglet est ouvert.

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const offset = Number(params.get("offset")) || 0;
  return bffRead("request.read", (session, organization) =>
    fetchCustomerFinanceOperations(session.accessToken, organization.id, params.get("month"), offset),
  );
}
