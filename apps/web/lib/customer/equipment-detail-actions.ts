"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf, idempotency } from "@/lib/customer/action-failure";
import { DOCUMENT_KINDS, HISTORY_KINDS, type EquipmentEditInput } from "@/lib/customer/equipment-detail";
import { keptDetails } from "@/lib/plate/plate-merge";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Actions de la fiche d'un équipement (R12, F08, F09). Confirmées en ligne (écart à l'ADR 0013 noté dans
// docs/web/pages-restaurateur.md) ; l'archivage passe par la file des équipements (equipment-outbox.ts).
// Une modification porte la version lue : si la fiche a changé entre-temps, l'API refuse (409).

type Result = { ok: true } | ActionFailure;

const STALE = "La fiche a changé entre-temps : elle vient d'être relue. Refaites la modification.";

async function call(path: string, init: { method: string; body?: BodyInit; key?: string; timeout?: number }): Promise<Result> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, {
      method: init.method,
      accessToken,
      headers: idempotency(init.key),
      body: init.body,
      signal: AbortSignal.timeout(init.timeout ?? 10_000),
    });
    return response.ok ? { ok: true } : failureOf(response, STALE);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

const equipment = (id: string) => `/v1/equipment/${encodeURIComponent(id)}`;
const orNull = (value: string) => (value.trim() ? value.trim() : null);

/** Seuls les champs présents sont modifiés ; un champ vide efface la valeur. */
export async function updateEquipment(equipmentId: string, input: Partial<EquipmentEditInput>, version: number) {
  const text = (key: Exclude<keyof EquipmentEditInput, "brand_id" | "plate_details">) => (input[key] === undefined ? undefined : orNull(input[key]));
  const power = text("power_kw");
  const brand =
    input.brand === undefined && input.brand_id === undefined
      ? {}
      : input.brand_id
        ? { brand_id: input.brand_id, custom_brand_name: null }
        : { brand_id: null, custom_brand_name: text("brand") };
  const result = await call(equipment(equipmentId), {
    method: "PATCH",
    body: JSON.stringify({
      name: text("name"),
      ...brand,
      model: text("model"),
      serial_number: text("serial_number"),
      power_kw: power ? Number(power.replace(",", ".")) : power,
      location_in_establishment: text("location_in_establishment"),
      description: text("description"),
      plate_details: input.plate_details && keptDetails(input.plate_details),
      version,
    }),
  });
  return !result.ok && result.kind === "conflict" ? { ...result, message: STALE } : result;
}

export async function moveEquipment(equipmentId: string, libraryId: string, version: number) {
  const result = await call(`${equipment(equipmentId)}/move`, {
    method: "POST",
    body: JSON.stringify({ library_id: libraryId, version }),
  });
  return !result.ok && result.kind === "conflict" ? { ...result, message: STALE } : result;
}

/** Un document par appel (limite de taille d'une action serveur) ; la même clé à chaque nouvel essai. */
export async function addEquipmentDocument(equipmentId: string, formData: FormData, key: string) {
  const file = formData.get("file");
  const kind = String(formData.get("kind") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, kind: "rejected", message: "Fichier illisible : choisissez-le de nouveau.", field: "file" } satisfies ActionFailure;
  if (!(DOCUMENT_KINDS as readonly string[]).includes(kind))
    return { ok: false, kind: "rejected", message: "Choisissez le type de document.", field: "kind" } satisfies ActionFailure;
  const body = new FormData();
  body.set("file", file, file.name);
  body.set("kind", kind);
  if (title) body.set("title", title);
  return call(`${equipment(equipmentId)}/documents`, { method: "POST", body, key, timeout: 60_000 });
}

export async function removeEquipmentDocument(documentId: string) {
  return call(`/v1/equipment-documents/${encodeURIComponent(documentId)}/archive`, { method: "POST" });
}

export async function declareHistoryEntry(
  equipmentId: string,
  input: { kind: string; occurred_on: string; description: string },
  key: string,
) {
  if (!(HISTORY_KINDS as readonly string[]).includes(input.kind))
    return { ok: false, kind: "rejected", message: "Choisissez le type.", field: "kind" } satisfies ActionFailure;
  return call(`${equipment(equipmentId)}/history`, {
    method: "POST",
    key,
    body: JSON.stringify({
      kind: input.kind,
      description: input.description.trim(),
      ...(input.occurred_on ? { occurred_on: input.occurred_on } : {}),
    }),
  });
}

export async function withdrawHistoryEntry(equipmentId: string, entryId: string, reason: string) {
  return call(`${equipment(equipmentId)}/history/${encodeURIComponent(entryId)}/withdraw`, {
    method: "POST",
    body: JSON.stringify({ reason: reason.trim() }),
  });
}
