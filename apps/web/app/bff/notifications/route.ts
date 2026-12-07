import type { NextRequest } from "next/server";

import { bffSessionRead } from "@/lib/bff/server";
import { parsePage } from "@/lib/customer/notifications";
import { fetchNotificationsPage } from "@/lib/customer/notifications-server";

// Lecture des notifications de l'utilisateur connecté par le navigateur (P13, ADR 0013, section 2).

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return bffSessionRead((session) =>
    fetchNotificationsPage(
      session.accessToken,
      params.get("non-lues") === "1",
      parsePage(params.get("page")),
    ),
  );
}
