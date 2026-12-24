"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Photo de profil, facultative, une image. Un technicien l'a sur son dossier (montrée aux restaurateurs qu'il a
// servis), les autres sur leur compte (vue d'eux seuls).
//   PUT    /v1/me/technician-profile/photo ou /v1/me/photo   dépôt (multipart), remplace la précédente
//   DELETE idem                                              retrait
// En ligne seulement.

export type PhotoOwner = "technician" | "account";
const PATHS: Record<PhotoOwner, string> = {
  technician: "/v1/me/technician-profile/photo",
  account: "/v1/me/photo",
};

type Result = { ok: true } | ActionFailure;

export async function setProfilePhoto(owner: PhotoOwner, formData: FormData): Promise<Result> {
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
    const response = await apiFetch(PATHS[owner === "technician" ? owner : "account"], {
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

export async function removeProfilePhoto(owner: PhotoOwner): Promise<Result> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    if (owner === "technician") {
      const response = await apiFetch(PATHS.technician, { method: "DELETE", accessToken });
      if (!response.ok) return failureOf(response);
    }
    // Un technicien a pu en déposer une sur son compte avant son dossier : elle reviendrait sinon.
    const response = await apiFetch(PATHS.account, { method: "DELETE", accessToken });
    return response.ok ? { ok: true } : failureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}
