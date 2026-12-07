"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Lecture des notifications (P13, F12) : actions « en file » (ADR 0013), elles ne préviennent personne.
// Marquer comme lu deux fois ne change rien : un nouvel essai est sans risque.

type Result = { ok: true } | ActionFailure;

async function post(path: string): Promise<Result> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, { method: "POST", accessToken });
    // Notification disparue entre-temps : il n'y a plus rien à marquer.
    if (response.ok || response.status === 404) return { ok: true };
    return failureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

export async function markNotificationRead(notificationId: string): Promise<Result> {
  return post(`/v1/me/notifications/${encodeURIComponent(notificationId)}/read`);
}

export async function markAllNotificationsRead(): Promise<Result> {
  return post("/v1/me/notifications/read-all");
}
