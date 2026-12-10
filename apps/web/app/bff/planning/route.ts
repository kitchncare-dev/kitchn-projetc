import { bffRead } from "@/lib/bff/server";
import { fetchCustomerSchedule } from "@/lib/schedule/server";

// Lecture du planning du restaurateur par le navigateur (ADR 0013, section 2) : organisation de la session.

export async function GET() {
  return bffRead("request.read", (session, organization) =>
    fetchCustomerSchedule(session.accessToken, organization.id),
  );
}
