"use server";

import { ApiUnavailableError, apiFetch, readApiError } from "@/lib/api/server";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Nouvelle demande d'intervention (R02, F13). Le navigateur enchaîne trois appels, pour rester sous la
// limite de taille d'une action serveur (une photo par appel) :
//   1. prepareRequest : fiche d'équipement « express » si besoin, puis brouillon (créé, ou modifié au retour) ;
//   2. uploadRequestPhoto : une photo par appel ;
//   3. sendRequest : envoi ; le navigateur remet le formulaire à zéro et affiche la liste des demandes.
// Rien n'est décidé ici : l'API contrôle droits, équipement, date et transitions ; ses messages sont affichés.
// Chaque création porte une clé Idempotency-Key fournie par le navigateur, la même à chaque nouvel essai : une
// réponse perdue puis un nouvel essai renvoient l'objet déjà créé au lieu d'en créer un second (ADR 0013).

const GENERIC = {
  unavailable:
    "Le service ne répond pas pour le moment. Réessayez dans quelques instants.",
  sessionLost: "Votre session a expiré. Connectez-vous, puis réessayez.",
} as const;

/** Rangement créé pour un établissement qui n'en a pas encore (F08 : un équipement est dans une bibliothèque). */
const DEFAULT_LIBRARY = "Cuisine";

export type Urgency = "URGENT" | "NORMAL" | "SCHEDULED";

type Failure = ActionFailure;

const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{1,255}$/;

/** En-tête Idempotency-Key, seulement si la clé reçue du navigateur est bien formée (sinon requête sans clé). */
function idempotency(key: string | null | undefined): HeadersInit | undefined {
  return key && IDEMPOTENCY_KEY.test(key) ? { "idempotency-key": key } : undefined;
}

/** Frais de déplacement estimés, en centimes ; `null` si l'API ne peut pas les calculer. */
export async function estimateTravelFee(
  establishmentId: string,
  urgency: Urgency,
): Promise<number | null> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return null;
    const response = await apiFetch(
      `/v1/establishments/${encodeURIComponent(establishmentId)}/travel-fee-estimate?urgency=${urgency}`,
      { accessToken },
    );
    if (!response.ok) return null;
    return ((await response.json()) as { travel_fee_cents: number })
      .travel_fee_cents;
  } catch {
    return null;
  }
}

export type PrepareInput = {
  establishmentId: string;
  /** Équipement choisi dans la liste, ou déjà créé lors d'un essai précédent. */
  equipmentId: string | null;
  /** Ajout express, quand l'équipement n'est pas dans la liste. */
  newEquipment: {
    name: string;
    thermalClass: "HOT" | "COLD";
    catalogTypeId: string | null;
  } | null;
  urgency: Urgency;
  /** Heure locale de Paris, « AAAA-MM-JJTHH:MM » (planifiée seulement). */
  scheduledFor: string | null;
  description: string;
  /** Brouillon créé lors d'un essai précédent : il est modifié au lieu d'en créer un second. */
  requestId: string | null;
  /** Clés d'idempotence, stables d'un essai à l'autre : création de l'équipement express et du brouillon. */
  keys: { equipment: string; draft: string };
};

export type PrepareResult =
  | { ok: true; equipmentId: string; requestId: string }
  | (Failure & { equipmentId: string | null; requestId: string | null });

/** « 2026-12-07T09:00 » à Paris → « 2026-12-07T09:00:00+01:00 » (l'API exige un fuseau). */
function parisDateTime(local: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  // Décalage de Paris à cette date (heure d'été ou d'hiver).
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Paris",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(asUtc));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  const offsetMinutes = Math.round((shown - asUtc) / 60_000);
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${local}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** Message d'erreur de l'API (en français), ou message générique ; `kind` guide la file des actions. */
async function failureOf(response: Response): Promise<Failure> {
  if (response.status === 401) return { ok: false, kind: "session", message: GENERIC.sessionLost };
  if (response.status >= 500 || response.status === 429)
    return { ok: false, kind: "unavailable", message: GENERIC.unavailable };
  const error = await readApiError(response);
  if (response.status === 403)
    return {
      ok: false,
      kind: "rejected",
      message:
        "Votre rôle ne permet pas cette action. Demandez-la à un responsable de votre organisation.",
    };
  if (error.code === "idempotency_key_reused")
    return {
      ok: false,
      kind: "conflict",
      message:
        "Cette demande a peut-être déjà été enregistrée. Consultez « Mes demandes » avant de la recréer.",
    };
  if (error.code === "idempotency_in_progress")
    return {
      ok: false,
      kind: "unavailable",
      message: "L'enregistrement précédent est encore en cours. Réessayez dans quelques secondes.",
    };
  const field = error.errors?.[0]?.field;
  return {
    ok: false,
    kind: response.status === 409 ? "conflict" : "rejected",
    message: error.detail ?? GENERIC.unavailable,
    field,
  };
}

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

/** Bibliothèque où ranger un nouvel équipement : la première de l'établissement, créée si besoin. */
async function libraryFor(
  establishmentId: string,
  accessToken: string,
  key: string,
): Promise<{ ok: true; id: string } | Failure> {
  const path = `/v1/establishments/${encodeURIComponent(establishmentId)}/libraries`;
  const list = await apiFetch(path, { accessToken });
  if (!list.ok) return failureOf(list);
  const libraries = await json<{ id: string }[]>(list);
  if (libraries.length > 0) return { ok: true, id: libraries[0].id };
  const created = await apiFetch(path, {
    method: "POST",
    accessToken,
    headers: idempotency(`${key}:library:${establishmentId}`),
    body: JSON.stringify({ name: DEFAULT_LIBRARY }),
  });
  if (!created.ok) return failureOf(created);
  return { ok: true, id: (await json<{ id: string }>(created)).id };
}

/** Type du catalogue s'il n'exige aucune caractéristique ; sinon le nom saisi suffit (« Autre »). */
async function usableCatalogType(
  typeId: string,
  accessToken: string,
): Promise<boolean> {
  const response = await apiFetch(
    `/v1/catalog/equipment-types/${encodeURIComponent(typeId)}`,
    { accessToken },
  );
  if (!response.ok) return false;
  const type = await json<{ attributes: { is_required: boolean }[] }>(response);
  return !type.attributes.some((attribute) => attribute.is_required);
}

export async function prepareRequest(input: PrepareInput): Promise<PrepareResult> {
  let equipmentId = input.equipmentId;
  let requestId = input.requestId;
  const fail = (failure: Failure) => ({ ...failure, equipmentId, requestId });

  if (!input.description.trim())
    return fail({ ok: false, kind: "rejected", message: "Décrivez la panne en quelques mots.", field: "description" });
  let scheduledFor: string | null = null;
  if (input.urgency === "SCHEDULED") {
    scheduledFor = input.scheduledFor ? parisDateTime(input.scheduledFor) : null;
    if (!scheduledFor)
      return fail({ ok: false, kind: "rejected", message: "Choisissez la date et l'heure de passage souhaitées.", field: "scheduled_for" });
  }

  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return fail({ ok: false, kind: "session", message: GENERIC.sessionLost });

    if (!equipmentId) {
      const draft = input.newEquipment;
      if (!draft || !draft.name.trim())
        return fail({ ok: false, kind: "rejected", message: "Choisissez l'équipement en panne, ou indiquez lequel.", field: "equipment" });
      const library = await libraryFor(input.establishmentId, accessToken, input.keys.draft);
      if (!library.ok) return fail(library);
      const useCatalog =
        draft.catalogTypeId !== null &&
        (await usableCatalogType(draft.catalogTypeId, accessToken));
      const created = await apiFetch(
        `/v1/libraries/${encodeURIComponent(library.id)}/equipment`,
        {
          method: "POST",
          accessToken,
          headers: idempotency(input.keys.equipment),
          body: JSON.stringify(
            useCatalog
              ? { equipment_type_id: draft.catalogTypeId }
              : { custom_type_name: draft.name.trim(), thermal_class: draft.thermalClass },
          ),
        },
      );
      if (!created.ok) return fail(await failureOf(created));
      equipmentId = (await json<{ id: string }>(created)).id;
    }

    const fields = {
      equipment_id: equipmentId,
      urgency: input.urgency,
      description: input.description.trim(),
    };
    const response = requestId
      ? await apiFetch(`/v1/service-requests/${encodeURIComponent(requestId)}`, {
          method: "PATCH",
          accessToken,
          body: JSON.stringify({ ...fields, scheduled_for: scheduledFor }),
        })
      : await apiFetch(
          `/v1/establishments/${encodeURIComponent(input.establishmentId)}/service-requests`,
          {
            method: "POST",
            accessToken,
            headers: idempotency(input.keys.draft),
            body: JSON.stringify(scheduledFor ? { ...fields, scheduled_for: scheduledFor } : fields),
          },
        );
    if (!response.ok) return fail(await failureOf(response));
    requestId = (await json<{ id: string }>(response)).id;
    return { ok: true, equipmentId, requestId };
  } catch (error) {
    if (error instanceof ApiUnavailableError)
      return fail({ ok: false, kind: "unavailable", message: GENERIC.unavailable });
    throw error;
  }
}

/** Une photo (ou un PDF) jointe au brouillon. */
export async function uploadRequestPhoto(
  requestId: string,
  formData: FormData,
  key: string,
): Promise<{ ok: true } | Failure> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, kind: "rejected", message: "Photo illisible : choisissez-la de nouveau." };
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return { ok: false, kind: "session", message: GENERIC.sessionLost };
    const body = new FormData();
    body.set("file", file, file.name);
    const response = await apiFetch(
      `/v1/service-requests/${encodeURIComponent(requestId)}/attachments`,
      {
        method: "POST",
        accessToken,
        headers: idempotency(key),
        body,
        signal: AbortSignal.timeout(60_000),
      },
    );
    if (response.ok) return { ok: true };
    const failure = await failureOf(response);
    return { ...failure, message: `${file.name} : ${failure.message}` };
  } catch (error) {
    if (error instanceof ApiUnavailableError)
      return { ok: false, kind: "unavailable", message: GENERIC.unavailable };
    throw error;
  }
}

/** Envoi du brouillon : la recherche d'un technicien commence. */
export async function sendRequest(
  requestId: string,
  key: string,
): Promise<{ ok: true } | Failure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return { ok: false, kind: "session", message: GENERIC.sessionLost };
    const response = await apiFetch(
      `/v1/service-requests/${encodeURIComponent(requestId)}/submit`,
      { method: "POST", accessToken, headers: idempotency(key) },
    );
    if (!response.ok) return failureOf(response);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiUnavailableError)
      return { ok: false, kind: "unavailable", message: GENERIC.unavailable };
    throw error;
  }
}
