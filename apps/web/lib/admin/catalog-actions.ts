"use server";

import { adminFailureOf } from "@/lib/admin/action-failure";
import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Modifications du catalogue (A30 à A33) et des frais de déplacement (A40). En ligne seulement (ADR 0013) :
// l'API valide, versionne et audite ; ses erreurs par champ reviennent dans `fields`.

type Result = { ok: true } | ActionFailure;

async function send(path: string, method: string, body: unknown): Promise<Result> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, { method, accessToken, body: JSON.stringify(body) });
    return response.ok ? { ok: true } : adminFailureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

const id = (value: string) => encodeURIComponent(value);
const CATALOG = "/v1/admin/catalog";

export async function createCategory(input: { parent_id: string; name: string; position: number }) {
  return send(`${CATALOG}/categories`, "POST", { parent_id: input.parent_id, name: input.name.trim(), position: input.position });
}

export async function updateCategory(categoryId: string, input: { name: string; position: number; is_active: boolean }) {
  return send(`${CATALOG}/categories/${id(categoryId)}`, "PATCH", { name: input.name.trim(), position: input.position, is_active: input.is_active });
}

export async function createType(input: { category_id: string; name: string; description: string }) {
  return send(`${CATALOG}/equipment-types`, "POST", {
    category_id: input.category_id,
    name: input.name.trim(),
    ...(input.description.trim() ? { description: input.description.trim() } : {}),
  });
}

export async function updateType(typeId: string, input: { category_id: string; name: string; description: string; is_active: boolean }) {
  return send(`${CATALOG}/equipment-types/${id(typeId)}`, "PATCH", {
    category_id: input.category_id,
    name: input.name.trim(),
    description: input.description.trim() || null,
    is_active: input.is_active,
  });
}

export async function setTypeAttributes(typeId: string, attributes: { attribute_definition_id: string; is_required: boolean }[]) {
  return send(`${CATALOG}/equipment-types/${id(typeId)}/attributes`, "PUT", { attributes });
}

type DefinitionInput = { label: string; unit: string; allowed_values: string };

const values = (text: string) => [...new Set(text.split("\n").map((line) => line.trim()).filter(Boolean))];

export async function createAttributeDefinition(input: DefinitionInput & { code: string; value_type: string }) {
  return send(`${CATALOG}/attribute-definitions`, "POST", {
    code: input.code.trim(),
    label: input.label.trim(),
    value_type: input.value_type,
    ...(input.unit.trim() ? { unit: input.unit.trim() } : {}),
    ...(input.value_type === "ENUM" ? { allowed_values: values(input.allowed_values) } : {}),
  });
}

export async function updateAttributeDefinition(definitionId: string, input: DefinitionInput & { value_type: string }) {
  return send(`${CATALOG}/attribute-definitions/${id(definitionId)}`, "PATCH", {
    label: input.label.trim(),
    unit: input.unit.trim() || null,
    ...(input.value_type === "ENUM" ? { allowed_values: values(input.allowed_values) } : {}),
  });
}

export async function createBrand(name: string) {
  return send(`${CATALOG}/brands`, "POST", { name: name.trim() });
}

export async function updateBrand(brandId: string, input: { name: string; is_active: boolean }) {
  return send(`${CATALOG}/brands/${id(brandId)}`, "PATCH", { name: input.name.trim(), is_active: input.is_active });
}

export async function setBrandTypes(brandId: string, typeIds: string[]) {
  return send(`${CATALOG}/brands/${id(brandId)}/equipment-types`, "PUT", { equipment_type_ids: [...new Set(typeIds)] });
}

export async function updateTravelFees(input: Record<string, number>) {
  return send("/v1/admin/travel-fees", "PUT", input);
}
