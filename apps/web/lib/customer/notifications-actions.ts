"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Lecture et suppression des notifications (P13, F12) : actions « en file » (ADR 0013), elles ne préviennent
// personne. Marquer comme lu ou supprimer deux fois ne change rien : un nouvel essai est sans risque.

type Result = { ok: true } | ActionFailure;

async function send(path: string, method: "POST" | "DELETE"): Promise<Result> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, { method, accessToken });
    // Notification disparue entre-temps (déjà supprimée) : il n'y a plus rien à faire.
    if (response.ok || response.status === 404) return { ok: true };
    return failureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

export async function markNotificationRead(notificationId: string): Promise<Result> {
  return send(`/v1/me/notifications/${encodeURIComponent(notificationId)}/read`, "POST");
}

export async function markAllNotificationsRead(): Promise<Result> {
  return send("/v1/me/notifications/read-all", "POST");
}

/** Supprime une notification : elle disparaît pour la personne, la base l'efface deux jours plus tard. */
export async function deleteNotification(notificationId: string): Promise<Result> {
  return send(`/v1/me/notifications/${encodeURIComponent(notificationId)}`, "DELETE");
}

/** Supprime toutes les notifications, ou seulement celles déjà lues. */
export async function deleteAllNotifications(readOnly: boolean): Promise<Result> {
  return send(`/v1/me/notifications${readOnly ? "?read_only=true" : ""}`, "DELETE");
}
