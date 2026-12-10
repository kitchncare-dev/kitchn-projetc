import {
  deleteAllNotifications,
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/customer/notifications-actions";
import { NOTIFICATIONS_KEY } from "@/lib/customer/notifications";
import type { OutboxHandler, OutboxItem } from "@/lib/offline/outbox";
import { doneAfter, doneSince, recordDone } from "@/lib/offline/recent";

// Lectures des notifications mises en file (P13, ADR 0013) : discrètes, sans notification de confirmation.
// L'interface les applique tout de suite (cloche, liste), qu'elles soient en attente ou déjà envoyées.

export const NOTIFICATION_READ_KIND = "notification-read";
export const NOTIFICATIONS_READ_ALL_KIND = "notifications-read-all";

export const NOTIFICATION_DELETE_KIND = "notification-delete";
export const NOTIFICATIONS_DELETE_ALL_KIND = "notifications-delete-all";

export type ReadVariables = { notificationId: string };
export type DeleteVariables = { notificationId: string };
/** `at` : heure de la suppression groupée ; `readOnly` : seulement les notifications déjà lues. */
export type DeleteAllVariables = { at: number; readOnly: boolean };
/** `at` : heure de « Tout marquer comme lu » ; les notifications arrivées après restent non lues. */
export type ReadAllVariables = { at: number };

const ALL = "notifications:all";
const ALL_DELETED = "notifications:deleted";
const ALL_READ_DELETED = "notifications:read-deleted";
const entity = (id: string) => `notification:${id}`;
const deletedEntity = (id: string) => `notification-deleted:${id}`;

export const notificationReadHandler: OutboxHandler = {
  invalidates: [NOTIFICATIONS_KEY],
  successMessage: () => null,
  async run({ item }) {
    const { notificationId } = item.variables as ReadVariables;
    const result = await markNotificationRead(notificationId);
    if (result.ok) recordDone(entity(notificationId), NOTIFICATION_READ_KIND);
    return result;
  },
};

export const notificationsReadAllHandler: OutboxHandler = {
  invalidates: [NOTIFICATIONS_KEY],
  successMessage: () => null,
  async run() {
    const result = await markAllNotificationsRead();
    if (result.ok) recordDone(ALL, NOTIFICATIONS_READ_ALL_KIND);
    return result;
  },
};

export const notificationDeleteHandler: OutboxHandler = {
  invalidates: [NOTIFICATIONS_KEY],
  successMessage: () => null,
  async run({ item }) {
    const { notificationId } = item.variables as DeleteVariables;
    const result = await deleteNotification(notificationId);
    if (result.ok) {
      recordDone(deletedEntity(notificationId), NOTIFICATION_DELETE_KIND);
      // Supprimée, elle ne compte plus parmi les non lues.
      recordDone(entity(notificationId), NOTIFICATION_DELETE_KIND);
    }
    return result;
  },
};

export const notificationsDeleteAllHandler: OutboxHandler = {
  invalidates: [NOTIFICATIONS_KEY],
  successMessage: () => null,
  async run({ item }) {
    const { readOnly } = item.variables as DeleteAllVariables;
    const result = await deleteAllNotifications(readOnly);
    if (result.ok) {
      recordDone(readOnly ? ALL_READ_DELETED : ALL_DELETED, NOTIFICATIONS_DELETE_ALL_KIND);
      if (!readOnly) recordDone(ALL, NOTIFICATIONS_DELETE_ALL_KIND);
    }
    return result;
  },
};

/** Lectures pas encore prises en compte par une lecture du serveur faite à `fetchedAt`. */
export type PendingReads = {
  ids: Set<string>;
  /** « Tout marquer comme lu » en attente ou envoyé après la lecture : heure de l'action. */
  allAt: number | null;
};

export function pendingReads(outbox: OutboxItem[], fetchedAt: number): PendingReads {
  const ids = new Set<string>();
  let allAt: number | null = doneAfter(ALL, fetchedAt) ? fetchedAt : null;
  for (const item of outbox) {
    if (item.status === "failed") continue;
    // Une suppression en attente retire aussi la notification du compte des non lues.
    if (item.kind === NOTIFICATION_READ_KIND || item.kind === NOTIFICATION_DELETE_KIND)
      ids.add((item.variables as ReadVariables).notificationId);
    if (item.kind === NOTIFICATIONS_READ_ALL_KIND)
      allAt = Math.max(allAt ?? 0, (item.variables as ReadAllVariables).at);
    if (item.kind === NOTIFICATIONS_DELETE_ALL_KIND && !(item.variables as DeleteAllVariables).readOnly)
      allAt = Math.max(allAt ?? 0, (item.variables as DeleteAllVariables).at);
  }
  return { ids, allAt };
}

/** Lue pour l'interface : par le serveur, en file, ou envoyée depuis la dernière lecture. */
export function isRead(
  notification: { id: string; read_at: string | null; created_at: string },
  pending: PendingReads,
  fetchedAt: number,
): boolean {
  return (
    notification.read_at !== null ||
    pending.ids.has(notification.id) ||
    doneAfter(entity(notification.id), fetchedAt) !== undefined ||
    (pending.allAt !== null && Date.parse(notification.created_at) <= pending.allAt)
  );
}

/** Nombre de non lues affiché : celui du serveur, moins les lectures qu'il ne connaît pas encore. */
export function unreadShown(serverCount: number, pending: PendingReads, fetchedAt: number): number {
  if (pending.allAt !== null) return 0;
  const read = new Set([...pending.ids, ...doneSince("notification:", fetchedAt)]);
  return Math.max(0, serverCount - read.size);
}

/** Suppressions pas encore prises en compte par une lecture du serveur faite à `fetchedAt`. */
export type PendingDeletions = {
  ids: Set<string>;
  /** Suppression de tout : heure de l'action. */
  allAt: number | null;
  /** Suppression des lues : heure de l'action. */
  readAt: number | null;
};

export function pendingDeletions(outbox: OutboxItem[], fetchedAt: number): PendingDeletions {
  const ids = new Set<string>();
  let allAt: number | null = doneAfter(ALL_DELETED, fetchedAt) ? fetchedAt : null;
  let readAt: number | null = doneAfter(ALL_READ_DELETED, fetchedAt) ? fetchedAt : null;
  for (const item of outbox) {
    if (item.status === "failed") continue;
    if (item.kind === NOTIFICATION_DELETE_KIND) ids.add((item.variables as DeleteVariables).notificationId);
    if (item.kind === NOTIFICATIONS_DELETE_ALL_KIND) {
      const { at, readOnly } = item.variables as DeleteAllVariables;
      if (readOnly) readAt = Math.max(readAt ?? 0, at);
      else allAt = Math.max(allAt ?? 0, at);
    }
  }
  return { ids, allAt, readAt };
}

/** Supprimée pour l'interface : en file, ou envoyée depuis la dernière lecture du serveur. */
export function isDeleted(
  notification: { id: string; created_at: string },
  read: boolean,
  pending: PendingDeletions,
  fetchedAt: number,
): boolean {
  const createdAt = Date.parse(notification.created_at);
  return (
    pending.ids.has(notification.id) ||
    doneAfter(deletedEntity(notification.id), fetchedAt) !== undefined ||
    (pending.allAt !== null && createdAt <= pending.allAt) ||
    (read && pending.readAt !== null && createdAt <= pending.readAt)
  );
}
