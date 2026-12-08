import "server-only";

import { readApiError } from "@/lib/api/server";
import type { ActionFailure } from "@/lib/offline/outbox";

// Outils communs aux actions serveur de l'espace restaurateur : messages génériques, en-tête Idempotency-Key,
// traduction d'une réponse d'erreur de l'API en échec compris par la file des actions (ADR 0013).
// Rien n'est décidé ici : les messages de l'API (en français) sont relayés tels quels.

export const GENERIC = {
  unavailable:
    "Le service ne répond pas pour le moment. Réessayez dans quelques instants.",
  sessionLost: "Votre session a expiré. Connectez-vous, puis réessayez.",
} as const;

export const SESSION_LOST: ActionFailure = { ok: false, kind: "session", message: GENERIC.sessionLost };
export const UNAVAILABLE: ActionFailure = { ok: false, kind: "unavailable", message: GENERIC.unavailable };

const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{1,255}$/;

/** En-tête Idempotency-Key, seulement si la clé reçue du navigateur est bien formée (sinon requête sans clé). */
export function idempotency(key: string | null | undefined): HeadersInit | undefined {
  return key && IDEMPOTENCY_KEY.test(key) ? { "idempotency-key": key } : undefined;
}

// Messages par défaut de la validation de l'API (class-validator, en anglais) : traduits pour l'interface.
const VALIDATION_MESSAGES: [RegExp, (match: RegExpMatchArray) => string][] = [
  [/must not be greater than (\S+)$/, (match) => `${match[1].replace(".", ",")} au plus.`],
  [/must not be less than (\S+)$/, (match) => `${match[1].replace(".", ",")} au moins.`],
  [/must be an integer number$/, () => "Nombre entier attendu."],
];

export function frenchFieldMessage(message: string): string {
  for (const [pattern, render] of VALIDATION_MESSAGES) {
    const match = message.match(pattern);
    if (match) return render(match);
  }
  return message;
}

/**
 * Message d'erreur de l'API (en français), ou message générique ; `kind` guide la file des actions.
 * `reusedKey` : message affiché quand la clé d'idempotence a déjà servi pour un autre contenu.
 */
export async function failureOf(
  response: Response,
  reusedKey = "Cette action a peut-être déjà été enregistrée. Rechargez la page avant de la refaire.",
): Promise<ActionFailure> {
  if (response.status === 401) return SESSION_LOST;
  if (response.status >= 500 || response.status === 429) return UNAVAILABLE;
  const error = await readApiError(response);
  if (response.status === 403)
    return {
      ok: false,
      kind: "rejected",
      message:
        "Votre rôle ne permet pas cette action. Demandez-la à un responsable de votre organisation.",
    };
  if (error.code === "idempotency_key_reused")
    return { ok: false, kind: "conflict", message: reusedKey };
  if (error.code === "idempotency_in_progress")
    return {
      ok: false,
      kind: "unavailable",
      message: "L'enregistrement précédent est encore en cours. Réessayez dans quelques secondes.",
    };
  const field = error.errors?.[0]?.field;
  const fields = error.errors?.length
    ? Object.fromEntries(
        error.errors.map((item) => [item.field, item.messages[0] ?? error.detail ?? ""]),
        error.errors.map((item) => [item.field, item.messages[0] ? frenchFieldMessage(item.messages[0]) : (error.detail ?? "")]),
      )
    : undefined;
  return {
    ok: false,
    kind: response.status === 409 ? "conflict" : "rejected",
    message: error.detail ?? GENERIC.unavailable,
    field,
    fields,
  };
}

/** Code d'erreur de l'API (`code`), sans consommer la réponse d'origine. */
export async function errorCode(response: Response): Promise<string | undefined> {
  return (await readApiError(response.clone())).code;
}
