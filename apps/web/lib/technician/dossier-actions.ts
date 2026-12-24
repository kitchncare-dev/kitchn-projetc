"use server";

import { ApiUnavailableError, apiFetch, readApiError } from "@/lib/api/server";
import { getFreshAccessToken } from "@/lib/session/cookies";
import { DOCUMENT_MAX_BYTES } from "@/lib/technician/documents";

// Justificatifs et envoi du dossier technicien (F10), partagés par l'inscription (P03) et le dossier (T02).
//   POST /v1/me/technician-profile/documents             dépôt (multipart)
//   POST /v1/me/technician-profile/documents/{id}/archive retrait
//   POST /v1/me/technician-profile/submit               envoi du dossier à l'administration
// Rien n'est décidé ici : l'API contrôle les pièces exigées et les transitions du dossier.

const GENERIC = {
  unavailable:
    "Le service ne répond pas pour le moment. Réessayez dans quelques instants.",
  sessionLost: "Votre session a expiré. Connectez-vous, puis réessayez.",
} as const;

export type DocumentType = {
  code: string;
  label: string;
  description: string | null;
  is_required: boolean;
  requires_expiry: boolean;
};

export type UploadedDocument = {
  id: string;
  document_type: string;
  original_name: string;
  expires_on: string | null;
  status: string;
};

export type UploadState = {
  status: "idle" | "error" | "uploaded";
  message: string;
  /** Champ concerné par l'erreur : fichier ou date d'expiration. */
  field: "file" | "expires_on" | null;
  document: UploadedDocument | null;
};

const UPLOAD_ERRORS: Record<
  string,
  { field: UploadState["field"]; message: string }
> = {
  file_too_large: {
    field: "file",
    message:
      "Ce fichier dépasse 10 Mo. Envoyez une photo moins lourde ou un PDF compressé.",
  },
  unsupported_file_type: {
    field: "file",
    message:
      "Format non accepté : envoyez une photo (JPEG, PNG, WebP, HEIC) ou un PDF.",
  },
  unreadable_photo: {
    field: "file",
    message:
      "Cette photo est illisible ou trop grande. Reprenez-la, ou envoyez un PDF.",
  },
  expiry_date_required: {
    field: "expires_on",
    message: "Indiquez la date d’expiration inscrite sur le document.",
  },
  document_expired: {
    field: "expires_on",
    message:
      "Ce document est expiré : déposez une version en cours de validité.",
  },
};

/** Dépôt d'un justificatif (multipart, transmis tel quel à l'API). */
export async function uploadDocument(
  _previous: UploadState,
  formData: FormData,
): Promise<UploadState> {
  const file = formData.get("file");
  const documentType = String(formData.get("document_type") ?? "");
  const expiresOn = String(formData.get("expires_on") ?? "").trim();
  const fail = (field: UploadState["field"], message: string): UploadState => ({
    status: "error",
    message,
    field,
    document: null,
  });

  if (!(file instanceof File) || file.size === 0)
    return fail("file", "Choisissez un fichier à déposer.");
  if (file.size > DOCUMENT_MAX_BYTES)
    return fail("file", UPLOAD_ERRORS.file_too_large.message);

  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return fail(null, GENERIC.sessionLost);
    const body = new FormData();
    body.set("document_type", documentType);
    if (expiresOn) body.set("expires_on", expiresOn);
    body.set("file", file, file.name);
    const response = await apiFetch("/v1/me/technician-profile/documents", {
      method: "POST",
      accessToken,
      body,
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      const error = await readApiError(response);
      const known = error.code ? UPLOAD_ERRORS[error.code] : undefined;
      if (known) return fail(known.field, known.message);
      if (response.status === 401) return fail(null, GENERIC.sessionLost);
      if (response.status === 422) {
        const onExpiry = (error.errors ?? []).some(
          (item) => item.field === "expires_on",
        );
        return onExpiry
          ? fail("expires_on", "Indiquez une date d’expiration valide.")
          : fail(
              "file",
              "Ce justificatif n’a pas pu être enregistré. Vérifiez le fichier, puis réessayez.",
            );
      }
      return fail(null, GENERIC.unavailable);
    }
    const document = (await response.json()) as UploadedDocument;
    return {
      status: "uploaded",
      message: "",
      field: null,
      document: {
        id: document.id,
        document_type: document.document_type,
        original_name: document.original_name,
        expires_on: document.expires_on,
        status: document.status,
      },
    };
  } catch (error) {
    if (error instanceof ApiUnavailableError)
      return fail(null, GENERIC.unavailable);
    throw error;
  }
}

/** Retrait d'un justificatif déposé par erreur (jamais un justificatif accepté : l'API le refuse). */
export async function archiveDocument(
  documentId: string,
): Promise<{ ok: boolean; message: string }> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return { ok: false, message: GENERIC.sessionLost };
    const response = await apiFetch(
      `/v1/me/technician-profile/documents/${encodeURIComponent(documentId)}/archive`,
      { method: "POST", accessToken },
    );
    if (response.ok) return { ok: true, message: "" };
    const error = await readApiError(response);
    if (error.code === "document_locked") {
      return {
        ok: false,
        message:
          "Ce justificatif a déjà été accepté : il ne peut plus être retiré.",
      };
    }
    return { ok: false, message: GENERIC.unavailable };
  } catch (error) {
    if (error instanceof ApiUnavailableError)
      return { ok: false, message: GENERIC.unavailable };
    throw error;
  }
}

export type SubmitState = {
  status: "idle" | "error" | "submitted";
  message: string;
  /** Pièces ou informations manquantes, telles que l'API les décrit (`incomplete_profile`). */
  missing: { field: string; message: string }[];
};

/** Envoi du dossier à l'administration (`POST /v1/me/technician-profile/submit`). */
export async function submitProfile(): Promise<SubmitState> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken)
      return { status: "error", message: GENERIC.sessionLost, missing: [] };
    const response = await apiFetch("/v1/me/technician-profile/submit", {
      method: "POST",
      accessToken,
    });
    if (response.ok) return { status: "submitted", message: "", missing: [] };
    const error = await readApiError(response);
    if (error.code === "incomplete_profile") {
      return {
        status: "error",
        message: "Votre dossier est incomplet. Il manque :",
        missing: (error.errors ?? []).map((item) => ({
          field: item.field,
          message: item.messages[0] ?? item.field,
        })),
      };
    }
    if (error.code === "invalid_transition") {
      return { status: "submitted", message: "", missing: [] };
    }
    return { status: "error", message: GENERIC.unavailable, missing: [] };
  } catch (error) {
    if (error instanceof ApiUnavailableError)
      return { status: "error", message: GENERIC.unavailable, missing: [] };
    throw error;
  }
}
