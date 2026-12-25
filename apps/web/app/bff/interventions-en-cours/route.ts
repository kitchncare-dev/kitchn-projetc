import { bffRead } from "@/lib/bff/server";
import { fetchOngoing } from "@/lib/customer/ongoing-server";

// Interventions en cours du restaurateur, relues par le navigateur (accueil) : organisation de la session.

export async function GET() {
  return bffRead("request.read", (session, organization) => fetchOngoing(session.accessToken, organization.id));
}
