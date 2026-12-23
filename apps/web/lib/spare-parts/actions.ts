"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf, idempotency } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";
import { parseEuros, type SparePartContact, type SparePartInput } from "@/lib/spare-parts/types";

// Pièces détachées (F31). En ligne seulement (ADR 0013) : rien ne part en file.
//   GET   /v1/spare-parts/{id}/contact                         coordonnées (tout utilisateur connecté)
//   POST  /v1/organizations/{id}/spare-parts                   proposer une pièce (Idempotency-Key)
//   PATCH /v1/organizations/{id}/spare-parts/{partId}          modifier
//   POST  /v1/organizations/{id}/spare-parts/{partId}/withdraw retirer
//   PUT | DELETE …/{partId}/photo                              photo

type Done = { ok: true };

async function send(
  path: string,
  init: { method: string; body?: BodyInit; key?: string; timeout?: number },
): Promise<Response | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    return await apiFetch(path, {
      method: init.method,
      accessToken,
      body: init.body,
      headers: init.key ? idempotency(init.key) : undefined,
      signal: init.timeout ? AbortSignal.timeout(init.timeout) : undefined,
    });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

async function done(response: Response | ActionFailure): Promise<Done | ActionFailure> {
  if (!(response instanceof Response)) return response;
  return response.ok ? { ok: true } : failureOf(response);
}

export async function revealSparePartContact(
  partId: string,
): Promise<{ ok: true; contact: SparePartContact } | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(`/v1/spare-parts/${partId}/contact`, { accessToken });
    if (!response.ok) return failureOf(response);
    return { ok: true, contact: (await response.json()) as SparePartContact };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

const orNull = (value: string) => (value.trim() === "" ? null : value.trim());

/** Crée (`partId` null) ou modifie une pièce. */
export async function saveSparePart(
  organizationId: string,
  partId: string | null,
  input: SparePartInput,
  key: string,
): Promise<Done | ActionFailure> {
  const price = parseEuros(input.price);
  if (price === undefined)
    return {
      ok: false,
      kind: "rejected",
      message: "Prix : un montant en euros, par exemple 45 ou 45,50.",
      field: "price",
      fields: { price: "Un montant en euros, par exemple 45 ou 45,50." },
    };
  // Une pièce existante peut passer à 0 (épuisée, plus visible) ; une nouvelle en compte une au moins
  const quantity = Number(input.quantity);
  const minimum = partId ? 0 : 1;
  if (input.quantity.trim() === "" || !Number.isInteger(quantity) || quantity < minimum)
    return {
      ok: false,
      kind: "rejected",
      message: `Quantité : un nombre entier, ${minimum} au moins.`,
      field: "quantity",
      fields: { quantity: `Un nombre entier, ${minimum} au moins.` },
    };
  const body = JSON.stringify({
    name: input.name.trim(),
    reference: orNull(input.reference),
    brand: orNull(input.brand),
    condition: input.condition,
    quantity,
    price_cents: price,
    description: orNull(input.description),
    address_line1: input.address_line1.trim(),
    postal_code: input.postal_code.trim(),
    city: input.city.trim(),
    contact_name: input.contact_name.trim(),
    contact_phone: input.contact_phone.trim(),
  });
  const base = `/v1/organizations/${organizationId}/spare-parts`;
  return done(
    partId
      ? await send(`${base}/${partId}`, { method: "PATCH", body })
      : await send(base, { method: "POST", body, key }),
  );
}

export async function withdrawSparePart(organizationId: string, partId: string) {
  return done(await send(`/v1/organizations/${organizationId}/spare-parts/${partId}/withdraw`, { method: "POST" }));
}

export async function setSparePartPhoto(organizationId: string, partId: string, formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, kind: "rejected", message: "Photo illisible : choisissez-la de nouveau." } satisfies ActionFailure;
  if (file.type && !file.type.startsWith("image/"))
    return { ok: false, kind: "rejected", message: "Choisissez une photo (JPEG, PNG, WebP ou HEIC)." } satisfies ActionFailure;
  const upload = new FormData();
  upload.set("file", file, file.name);
  return done(
    await send(`/v1/organizations/${organizationId}/spare-parts/${partId}/photo`, {
      method: "PUT",
      body: upload,
      timeout: 60_000,
    }),
  );
}

export async function removeSparePartPhoto(organizationId: string, partId: string) {
  return done(await send(`/v1/organizations/${organizationId}/spare-parts/${partId}/photo`, { method: "DELETE" }));
}
