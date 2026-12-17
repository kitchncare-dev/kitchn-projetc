import { bffRead } from "@/lib/bff/server";
import { fetchCustomerFinanceExport } from "@/lib/finances/server";

// Export CSV des dépenses du mois (?month=AAAA-MM), produit par l'API au clic sur « Exporter ».

export async function GET(request: Request) {
  const month = new URL(request.url).searchParams.get("month");
  return bffRead("request.read", (session, organization) =>
    fetchCustomerFinanceExport(session.accessToken, organization.id, month),
  );
}
