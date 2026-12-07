import "server-only";

import { apiFetch } from "@/lib/api/server";
import {
  NOTIFICATIONS_PAGE_SIZE,
  type NotificationsPage,
  type UnreadCount,
} from "@/lib/customer/notifications";

/** Une page des notifications de l'utilisateur connecté (API) ; `null` si l'API répond 401. */
export async function fetchNotificationsPage(
  accessToken: string,
  unreadOnly: boolean,
  page: number,
): Promise<NotificationsPage | null> {
  const query = new URLSearchParams({
    limit: String(NOTIFICATIONS_PAGE_SIZE),
    offset: String((page - 1) * NOTIFICATIONS_PAGE_SIZE),
  });
  if (unreadOnly) query.set("unread_only", "true");
  const response = await apiFetch(`/v1/me/notifications?${query}`, { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Notifications indisponibles");
  const body = (await response.json()) as Omit<NotificationsPage, "fetchedAt">;
  return {
    items: body.items,
    total: body.total,
    unread_count: body.unread_count,
    fetchedAt: Date.now(),
  };
}

/** Nombre de notifications non lues ; `null` si l'API répond 401. */
export async function fetchUnreadCount(accessToken: string): Promise<UnreadCount | null> {
  const response = await apiFetch("/v1/me/notifications/unread-count", { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Compteur indisponible");
  const body = (await response.json()) as { unread_count: number };
  return { unread_count: body.unread_count, fetchedAt: Date.now() };
}
