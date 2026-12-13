"use server";

import { adminFailureOf } from "@/lib/admin/action-failure";
import type { ReviewResolution } from "@/lib/admin/review-reports";
import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Décision sur un avis signalé (F23) : en ligne seulement ; l'API vérifie `admin:review.moderate` et l'audite.

export async function resolveReviewReport(reportId: string, resolution: ReviewResolution): Promise<{ ok: true } | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(`/v1/admin/review-reports/${encodeURIComponent(reportId)}/resolve`, {
      method: "POST",
      accessToken,
      body: JSON.stringify({ resolution }),
    });
    return response.ok ? { ok: true } : adminFailureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}
