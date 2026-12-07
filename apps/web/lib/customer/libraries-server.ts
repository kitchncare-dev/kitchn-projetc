import "server-only";

import { apiFetch } from "@/lib/api/server";
import { failureOf, idempotency } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";

/** Rangement créé pour un établissement qui n'en a pas encore (F08 : un équipement est dans une bibliothèque). */
export const DEFAULT_LIBRARY = "Cuisine";

/**
 * Bibliothèque où ranger un nouvel équipement : la première de l'établissement, créée si besoin
 * (droit `library.manage`, contrôlé par l'API). La clé d'idempotence évite d'en créer deux à un nouvel essai.
 */
export async function libraryFor(
  establishmentId: string,
  accessToken: string,
  key: string,
): Promise<{ ok: true; id: string } | ActionFailure> {
  const path = `/v1/establishments/${encodeURIComponent(establishmentId)}/libraries`;
  const list = await apiFetch(path, { accessToken });
  if (!list.ok) return failureOf(list);
  const libraries = (await list.json()) as { id: string }[];
  if (libraries.length > 0) return { ok: true, id: libraries[0].id };
  const created = await apiFetch(path, {
    method: "POST",
    accessToken,
    headers: idempotency(`${key}:library:${establishmentId}`),
    body: JSON.stringify({ name: DEFAULT_LIBRARY }),
  });
  if (!created.ok) return failureOf(created);
  return { ok: true, id: ((await created.json()) as { id: string }).id };
}
