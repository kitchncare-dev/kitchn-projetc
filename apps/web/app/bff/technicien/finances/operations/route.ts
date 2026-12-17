import { bffSessionRead } from "@/lib/bff/server";
import { fetchTechnicianFinanceOperations } from "@/lib/finances/server";

// Opérations du mois, 20 par page (?month=AAAA-MM&offset=n), lues seulement quand l'onglet est ouvert.

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const offset = Number(params.get("offset")) || 0;
  return bffSessionRead((session) =>
    fetchTechnicianFinanceOperations(session.accessToken, params.get("month"), offset),
  );
}
