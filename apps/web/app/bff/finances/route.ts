import { bffRead } from "@/lib/bff/server";
import { fetchCustomerFinances } from "@/lib/finances/server";

// Lecture des dépenses du restaurateur par le navigateur (ADR 0013, section 2), mois en paramètre (?month=AAAA-MM).

export async function GET(request: Request) {
  const month = new URL(request.url).searchParams.get("month");
  return bffRead("request.read", (session, organization) =>
    fetchCustomerFinances(session.accessToken, organization.id, month),
  );
}
