import { bffSessionRead } from "@/lib/bff/server";
import { fetchTechnicianFinances } from "@/lib/finances/server";

// Lecture des recettes du technicien par le navigateur (ADR 0013, section 2), mois en paramètre (?month=AAAA-MM).

export async function GET(request: Request) {
  const month = new URL(request.url).searchParams.get("month");
  return bffSessionRead((session) => fetchTechnicianFinances(session.accessToken, month));
}
