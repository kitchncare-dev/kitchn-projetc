"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf, idempotency } from "@/lib/customer/action-failure";
import type { EstablishmentInput } from "@/lib/customer/establishments";
import { getActiveCustomerOrganizationId } from "@/lib/customer/active-organization";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Établissements et bibliothèques (R20, R21, F04, F08). En ligne seulement : l'adresse est localisée par l'API
// à chaque enregistrement (écart à l'ADR 0013 noté dans docs/web/pages-restaurateur.md). L'organisation vient
// de la session, jamais du navigateur.

type Result<T = undefined> = ({ ok: true } & (T extends undefined ? object : { data: T })) | ActionFailure;

async function send<T>(path: string, init: { method: string; body?: unknown; key?: string }): Promise<({ ok: true; data: T }) | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, {
      method: init.method,
      accessToken,
      headers: idempotency(init.key),
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (!response.ok) return failureOf(response);
    return { ok: true, data: (await response.json().catch(() => null)) as T };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

const orNull = (value: string) => (value.trim() ? value.trim() : null);

function body(input: EstablishmentInput) {
  return {
    name: input.name.trim(),
    // Sans choix, le champ n'est pas envoyé : l'API garde la valeur actuelle.
    ...(input.kind ? { kind: input.kind } : {}),
    address_line1: input.address_line1.trim(),
    address_line2: orNull(input.address_line2),
    postal_code: input.postal_code.trim(),
    city: input.city.trim(),
    contact_name: orNull(input.contact_name),
    contact_phone: orNull(input.contact_phone),
    access_instructions: orNull(input.access_instructions),
  };
}

export async function createEstablishment(input: EstablishmentInput): Promise<Result<{ id: string }>> {
  const organizationId = await getActiveCustomerOrganizationId();
  if (!organizationId) return SESSION_LOST;
  return send<{ id: string }>(`/v1/organizations/${encodeURIComponent(organizationId)}/establishments`, {
    method: "POST",
    body: body(input),
  });
}

export async function updateEstablishment(establishmentId: string, input: EstablishmentInput): Promise<Result> {
  const result = await send(`/v1/establishments/${encodeURIComponent(establishmentId)}`, { method: "PATCH", body: body(input) });
  return result.ok ? { ok: true } : result;
}

export async function archiveEstablishment(establishmentId: string): Promise<Result> {
  const result = await send(`/v1/establishments/${encodeURIComponent(establishmentId)}/archive`, { method: "POST" });
  return result.ok ? { ok: true } : result;
}

export async function addLibrary(establishmentId: string, name: string, key: string): Promise<Result> {
  const result = await send(`/v1/establishments/${encodeURIComponent(establishmentId)}/libraries`, {
    method: "POST",
    body: { name: name.trim() },
    key,
  });
  return result.ok ? { ok: true } : result;
}

export async function renameLibrary(libraryId: string, name: string): Promise<Result> {
  const result = await send(`/v1/libraries/${encodeURIComponent(libraryId)}`, { method: "PATCH", body: { name: name.trim() } });
  return result.ok ? { ok: true } : result;
}

/** Remplace la liste des membres ayant accès à l'établissement (liste complète, lue juste avant). */
export async function setEstablishmentAccess(establishmentId: string, userIds: string[]): Promise<Result> {
  const result = await send(`/v1/establishments/${encodeURIComponent(establishmentId)}/members`, {
    method: "PUT",
    body: { user_ids: userIds },
  });
  return result.ok ? { ok: true } : result;
}

/** Photo d'accès (R21) : une image, envoyée seule (limite de taille d'une action serveur), remplace la précédente. */
export async function setEstablishmentAccessPhoto(establishmentId: string, formData: FormData): Promise<Result> {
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
    const response = await apiFetch(`/v1/establishments/${encodeURIComponent(establishmentId)}/access-photo`, {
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

export async function removeEstablishmentAccessPhoto(establishmentId: string): Promise<Result> {
  const result = await send(`/v1/establishments/${encodeURIComponent(establishmentId)}/access-photo`, { method: "DELETE" });
  return result.ok ? { ok: true } : result;
}
