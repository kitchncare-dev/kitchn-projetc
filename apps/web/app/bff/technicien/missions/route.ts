import { bffSessionRead } from "@/lib/bff/server";
import { fetchAssignments } from "@/lib/technician/offers-server";

// Lecture des missions en cours du technicien par le navigateur (T12, ADR 0013, section 2).

export async function GET() {
  return bffSessionRead((session) => fetchAssignments(session.accessToken));
}
