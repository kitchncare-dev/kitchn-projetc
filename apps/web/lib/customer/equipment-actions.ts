"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import {
  SESSION_LOST,
  UNAVAILABLE,
  errorCode,
  failureOf,
  idempotency,
} from "@/lib/customer/action-failure";
import { MAX_QUANTITY, type ThermalClass } from "@/lib/customer/equipment";
import { libraryFor } from "@/lib/customer/libraries-server";
import type { PlateDetail } from "@/lib/plate/plate-merge";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Ajout, archivage et restauration d'équipements (R10, R11, F08) : actions « en file » (ADR 0013), elles ne
// préviennent personne et n'engagent aucun prix. Rien n'est décidé ici : l'API contrôle droits, type,
// caractéristiques et marque ; ses messages sont affichés tels quels. Un ajout porte une clé Idempotency-Key
// fournie par le navigateur, la même à chaque nouvel essai : jamais de doublon après une réponse perdue.

export type AttributeValue = string | number | boolean;

/** Champs de la fiche (noms de l'API) ; seuls les champs remplis sont envoyés. */
export type EquipmentFields = {
  equipment_type_id?: string;
  custom_type_name?: string;
  thermal_class?: ThermalClass;
  name?: string;
  brand_id?: string;
  custom_brand_name?: string;
  model?: string;
  serial_number?: string;
  power_kw?: number;
  location_in_establishment?: string;
  attributes?: Record<string, AttributeValue>;
  plate_details?: PlateDetail[];
};

export type NewEquipmentInput = {
  establishmentId: string;
  /** Bibliothèque choisie ; `null` : la première de l'établissement, créée (« Cuisine ») si besoin. */
  libraryId: string | null;
  quantity: number;
  fields: EquipmentFields;
  /** Clé d'idempotence, stable d'un essai à l'autre. */
  key: string;
};

export type CreateEquipmentResult = { ok: true; ids: string[]; libraryId: string } | ActionFailure;

const REUSED =
  "Cet équipement a peut-être déjà été ajouté. Consultez « Équipements » avant de recommencer.";

export async function createEquipment(input: NewEquipmentInput): Promise<CreateEquipmentResult> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;

    let libraryId = input.libraryId;
    if (!libraryId) {
      const library = await libraryFor(input.establishmentId, accessToken, input.key);
      if (!library.ok) return library;
      libraryId = library.id;
    }

    const quantity = Math.min(MAX_QUANTITY, Math.max(1, Math.floor(input.quantity) || 1));
    const path = `/v1/libraries/${encodeURIComponent(libraryId)}/equipment`;
    const response =
      quantity === 1
        ? await apiFetch(path, {
            method: "POST",
            accessToken,
            headers: idempotency(input.key),
            body: JSON.stringify(input.fields),
          })
        : await apiFetch(`${path}/batch`, {
            method: "POST",
            accessToken,
            headers: idempotency(input.key),
            // Appareils identiques : le numéro de série, propre à chacun, se complète ensuite sur chaque fiche.
            body: JSON.stringify({
              common: { ...input.fields, serial_number: undefined },
              items: Array.from({ length: quantity }, () => ({})),
            }),
          });
    if (!response.ok) return failureOf(response, REUSED);
    const body = (await response.json()) as { id: string } | { id: string }[];
    return { ok: true, ids: Array.isArray(body) ? body.map((item) => item.id) : [body.id], libraryId };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

/** Archive (`true`) ou restaure (`false`) ; déjà dans l'état voulu : rien à faire, c'est un succès. */
async function setArchived(
  equipmentId: string,
  archived: boolean,
): Promise<{ ok: true } | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(
      `/v1/equipment/${encodeURIComponent(equipmentId)}/${archived ? "archive" : "restore"}`,
      { method: "POST", accessToken },
    );
    if (response.ok) return { ok: true };
    if (response.status === 409) {
      const code = await errorCode(response);
      if (code === (archived ? "equipment_already_archived" : "equipment_not_archived"))
        return { ok: true };
    }
    return failureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

export async function archiveEquipment(equipmentId: string) {
  return setArchived(equipmentId, true);
}

export async function restoreEquipment(equipmentId: string) {
  return setArchived(equipmentId, false);
}
