import { bffSessionRead } from "@/lib/bff/server";
import { fetchTechnicianSchedule } from "@/lib/schedule/server";

// Lecture du planning du technicien par le navigateur (ADR 0013, section 2).

export async function GET() {
  return bffSessionRead((session) => fetchTechnicianSchedule(session.accessToken));
}
