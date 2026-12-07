import { bffSessionRead } from "@/lib/bff/server";
import { fetchUnreadCount } from "@/lib/customer/notifications-server";

// Pastille de la cloche (P13) : nombre de notifications non lues, relu par le navigateur.

export async function GET() {
  return bffSessionRead((session) => fetchUnreadCount(session.accessToken));
}
