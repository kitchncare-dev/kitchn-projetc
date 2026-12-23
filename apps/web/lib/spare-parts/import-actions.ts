"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";
import type {
  SparePartImportReport,
  SparePartImportSettings,
  SparePartIntegration,
} from "@/lib/spare-parts/types";

// Import et synchronisation des pièces (F31, R28). En ligne seulement (ADR 0013).
//   PUT    /v1/organizations/{id}/spare-parts/integration        valeurs des pièces importées
//   POST   /v1/organizations/{id}/spare-parts/import?dry_run=…   fichier CSV (aperçu puis import)
//   POST   /v1/organizations/{id}/spare-parts/integration/token  jeton (montré une fois)
//   DELETE /v1/organizations/{id}/spare-parts/integration/token  révocation

async function call<T>(
  path: string,
  init: { method: string; body?: BodyInit; timeout?: number },
  read: (response: Response) => Promise<T>,
): Promise<{ ok: true; value: T } | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, {
      method: init.method,
      accessToken,
      body: init.body,
      signal: init.timeout ? AbortSignal.timeout(init.timeout) : undefined,
    });
    if (!response.ok) return failureOf(response);
    return { ok: true, value: await read(response) };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

const json = <T>(response: Response) => response.json() as Promise<T>;
const base = (organizationId: string) => `/v1/organizations/${organizationId}/spare-parts`;

export async function saveImportSettings(organizationId: string, input: SparePartImportSettings) {
  const body = JSON.stringify({
    address_line1: input.address_line1.trim(),
    postal_code: input.postal_code.trim(),
    city: input.city.trim(),
    contact_name: input.contact_name.trim(),
    contact_phone: input.contact_phone.trim(),
    default_condition: input.default_condition,
  });
  return call(`${base(organizationId)}/integration`, { method: "PUT", body }, json<SparePartIntegration>);
}

/** Aperçu (`dryRun`) ou import du fichier ; le même fichier est renvoyé pour l'import après l'aperçu. */
export async function importSparePartsFile(organizationId: string, formData: FormData, dryRun: boolean) {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, kind: "rejected", message: "Fichier illisible : choisissez-le de nouveau." } satisfies ActionFailure;
  if (file.size > 2 * 1024 * 1024)
    return {
      ok: false,
      kind: "rejected",
      message: "Fichier trop gros : 2 Mo au plus. Découpez-le en plusieurs fichiers.",
    } satisfies ActionFailure;
  const upload = new FormData();
  upload.set("file", file, file.name);
  return call(
    `${base(organizationId)}/import${dryRun ? "?dry_run=true" : ""}`,
    { method: "POST", body: upload, timeout: 60_000 },
    json<SparePartImportReport>,
  );
}

export async function createSyncToken(organizationId: string) {
  return call(`${base(organizationId)}/integration/token`, { method: "POST" }, json<{ token: string; hint: string }>);
}

export async function revokeSyncToken(organizationId: string) {
  return call(`${base(organizationId)}/integration/token`, { method: "DELETE" }, async () => null);
}
