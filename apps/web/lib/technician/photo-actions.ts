"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Photo de profil du technicien (profil) : facultative, une image, montrée aux restaurateurs qu'il a servis.
//   PUT    /v1/me/technician-profile/photo   dépôt (multipart), remplace la précédente
//   DELETE /v1/me/technician-profile/photo   retrait
// En ligne seulement.

type Result = { ok: true } | ActionFailure;

export async function setTechnicianPhoto(formData: FormData): Promise<Result> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, kind: "rejected", message: "Photo illisible : choisissez-la de nouveau.", field: "file" };
  if (file.type && !file.type.startsWith("image/"))
    return { ok: false, kind: "rejected", message: "Choisissez une photo (JPEG, PNG, WebP ou HEIC).", field: "file" };
  const upload = new FormData();
  upload.set("file", file, file.name);
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch("/v1/me/technician-profile/photo", {
      method: "PUT",
      accessToken,
      body: upload,
      signal: AbortSignal.timeout(60_000),
    });
    return response.ok ? { ok: true } : failureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

export async function removeTechnicianPhoto(): Promise<Result> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch("/v1/me/technician-profile/photo", { method: "DELETE", accessToken });
    return response.ok ? { ok: true } : failureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}
