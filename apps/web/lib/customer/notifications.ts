// Centre de notifications (P13, F12) : types, clés du cache et adresses des routes /bff, partagés entre le
// serveur (premier rendu) et le navigateur (cache client).

export const NOTIFICATIONS_PAGE_SIZE = 20;

export type Notification = {
  id: string;
  type: string;
  title: string;
  body: string;
  /** Page de l'application à ouvrir (« /demandes/… ») ; `null` si la notification ne mène nulle part. */
  link: string | null;
  read_at: string | null;
  created_at: string;
};

export type NotificationsPage = {
  items: Notification[];
  total: number;
  unread_count: number;
  /** Heure de lecture côté serveur (ms) : la plus récente des deux copies (serveur, cache) l'emporte. */
  fetchedAt: number;
};

export type UnreadCount = { unread_count: number; fetchedAt: number };

/** Toutes les clés du centre commencent par NOTIFICATIONS_KEY (relues ensemble après une lecture). */
export const NOTIFICATIONS_KEY = "notifications";
export const notificationsKey = (ownerId: string, unreadOnly: boolean, page: number) =>
  [NOTIFICATIONS_KEY, ownerId, "list", unreadOnly ? "unread" : "all", page] as const;
export const unreadCountKey = (ownerId: string) => [NOTIFICATIONS_KEY, ownerId, "unread-count"] as const;

export function parsePage(value: string | null | undefined): number {
  return Math.max(1, Math.floor(Number(value)) || 1);
}

/** Adresse de la route /bff de la liste (l'utilisateur vient de la session, jamais du navigateur). */
export function notificationsBffPath(unreadOnly: boolean, page: number): string {
  const params = new URLSearchParams();
  if (unreadOnly) params.set("non-lues", "1");
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/bff/notifications?${query}` : "/bff/notifications";
}

export const UNREAD_COUNT_BFF_PATH = "/bff/notifications/non-lues";

/** Lien interne sûr (« /… », jamais « //… » ni une autre origine) ; sinon `null`. */
export function safeInternalLink(link: string | null): string | null {
  if (!link || !link.startsWith("/") || link.startsWith("//") || link.startsWith("/\\")) return null;
  return link;
}
