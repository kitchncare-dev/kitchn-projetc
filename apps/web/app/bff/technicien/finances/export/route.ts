import { bffSessionRead } from "@/lib/bff/server";
import { fetchTechnicianFinanceExport } from "@/lib/finances/server";

// Export CSV des recettes du mois (?month=AAAA-MM), produit par l'API au clic sur « Exporter ».

export async function GET(request: Request) {
  const month = new URL(request.url).searchParams.get("month");
  return bffSessionRead((session) => fetchTechnicianFinanceExport(session.accessToken, month));
}
