"use server";

import { headers } from "next/headers";

import { browserHeaders } from "@/lib/api/browser-headers";
import { ApiUnavailableError, apiFetch, readApiError, type ApiErrorBody } from "@/lib/api/server";
import { getFreshAccessToken, storeSessionTokens } from "@/lib/session/cookies";

import { FIELD_MESSAGES, STEP_OF_FIELD, type SignupField, type SignupStep } from "./fields";

// Inscription d'un restaurateur (P03) : le serveur Next.js enchaîne trois appels de l'API, sans rien décider.
//   1. POST /v1/auth/register                    compte et session (F02)
//   2. POST /v1/organizations (type CUSTOMER)     entreprise, dont l'utilisateur devient propriétaire (F04)
//   3. POST /v1/organizations/{id}/establishments premier établissement (F04)
// Si l'appel 2 ou 3 échoue, ce qui est déjà créé est conservé : le formulaire renvoie l'état d'avancement
// et le nouvel envoi reprend à l'étape qui a échoué (le compte n'est jamais créé deux fois).

export type SignupState = {
  status: "idle" | "error" | "done";
  /** Message général, au-dessus du formulaire. */
  message: string;
  /** Erreurs par champ, affichées sous chaque champ. */
  fieldErrors: Partial<Record<SignupField, string>>;
  /** Étape à afficher après la réponse (celle du premier champ en erreur). */
  step: SignupStep;
  accountCreated: boolean;
  organizationId: string | null;
  email: string;
};

const GENERIC = {
  unavailable: "Le service ne répond pas pour le moment. Réessayez dans quelques instants.",
  throttled: "Trop de tentatives. Patientez quelques minutes, puis réessayez.",
  invalid: "Certaines informations sont à corriger.",
  sessionLost:
    "Votre compte est créé, mais votre session a expiré. Connectez-vous pour terminer l’inscription de votre entreprise.",
} as const;

type Values = Record<SignupField, string>;

function readValues(formData: FormData): Values {
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  return {
    first_name: text("first_name"),
    last_name: text("last_name"),
    email: text("email"),
    phone: text("phone"),
    password: String(formData.get("password") ?? ""),
    legal_name: text("legal_name"),
    trade_name: text("trade_name"),
    siret: text("siret").replace(/\s+/g, ""),
    establishment_name: text("establishment_name"),
    establishment_kind: text("establishment_kind"),
    address_line1: text("address_line1"),
    address_line2: text("address_line2"),
    postal_code: text("postal_code").replace(/\s+/g, ""),
    city: text("city"),
    access_instructions: text("access_instructions"),
    accepted_legal_document_ids: "",
  };
}

/** Champ facultatif : absent de la requête s'il est vide. */
function optional(value: string): string | undefined {
  return value === "" ? undefined : value;
}

function failure(
  previous: Pick<SignupState, "accountCreated" | "organizationId" | "email">,
  message: string,
  fieldErrors: SignupState["fieldErrors"] = {},
  fallbackStep: SignupStep = 1,
): SignupState {
  const steps = (Object.keys(fieldErrors) as SignupField[]).map((field) => STEP_OF_FIELD[field]);
  return {
    status: "error",
    message,
    fieldErrors,
    step: steps.length > 0 ? (Math.min(...steps) as SignupStep) : fallbackStep,
    ...previous,
  };
}

/** Erreurs de validation de l'API (422) vers les champs du formulaire. */
function mapValidationErrors(
  error: ApiErrorBody,
  rename: Partial<Record<string, SignupField>> = {},
): SignupState["fieldErrors"] {
  const result: SignupState["fieldErrors"] = {};
  for (const item of error.errors ?? []) {
    const field = (rename[item.field] ?? item.field) as SignupField;
    if (field in FIELD_MESSAGES) result[field] = FIELD_MESSAGES[field];
  }
  return result;
}

async function postJson(path: string, body: unknown, accessToken?: string) {
  return apiFetch(path, {
    method: "POST",
    headers: browserHeaders(await headers()),
    body: JSON.stringify(body),
    accessToken,
  });
}

export async function signupCustomer(previous: SignupState, formData: FormData): Promise<SignupState> {
  const values = readValues(formData);
  const legalIds = formData.getAll("accepted_legal_document_ids").map(String).filter(Boolean);
  const progress = {
    accountCreated: previous.accountCreated,
    organizationId: previous.organizationId,
    email: previous.accountCreated ? previous.email : values.email,
  };

  try {
    // 1. Compte
    let accessToken: string | undefined;
    if (!progress.accountCreated) {
      if (legalIds.length === 0) {
        return failure(progress, GENERIC.invalid, {
          accepted_legal_document_ids: FIELD_MESSAGES.accepted_legal_document_ids,
        });
      }
      const response = await postJson("/v1/auth/register", {
        email: values.email,
        password: values.password,
        first_name: values.first_name,
        last_name: values.last_name,
        phone: optional(values.phone),
        accepted_legal_document_ids: legalIds,
        device: { type: "WEB" },
      });
      if (!response.ok) {
        const error = await readApiError(response);
        if (response.status === 429) return failure(progress, GENERIC.throttled);
        if (error.code === "email_taken") {
          return failure(progress, GENERIC.invalid, {
            email: "Un compte existe déjà avec cette adresse. Connectez-vous, ou utilisez une autre adresse.",
          });
        }
        if (error.code === "legal_acceptance_required" || error.code === "unknown_legal_document") {
          return failure(progress, GENERIC.invalid, {
            accepted_legal_document_ids:
              "Les conditions d’utilisation ont été mises à jour. Rechargez la page pour lire et accepter la nouvelle version.",
          });
        }
        if (response.status === 422) return failure(progress, GENERIC.invalid, mapValidationErrors(error));
        return failure(progress, GENERIC.unavailable);
      }
      const body = (await response.json()) as {
        access_token: string;
        refresh_token: string;
        expires_in: number;
      };
      await storeSessionTokens({
        accessToken: body.access_token,
        refreshToken: body.refresh_token,
        expiresIn: body.expires_in,
      });
      accessToken = body.access_token;
      progress.accountCreated = true;
    } else {
      accessToken = await getFreshAccessToken();
      if (!accessToken) return failure(progress, GENERIC.sessionLost, {}, 2);
    }

    // 2. Entreprise
    if (!progress.organizationId) {
      const response = await postJson(
        "/v1/organizations",
        {
          type: "CUSTOMER",
          legal_name: values.legal_name,
          trade_name: optional(values.trade_name),
          siret: optional(values.siret),
        },
        accessToken,
      );
      if (!response.ok) {
        const error = await readApiError(response);
        const created = "Votre compte est créé. Corrigez les informations de l’entreprise pour terminer.";
        if (response.status === 401) return failure(progress, GENERIC.sessionLost, {}, 2);
        if (error.code === "siret_taken") {
          return failure(progress, created, {
            siret: "Une entreprise est déjà inscrite avec ce SIRET. Si c’est la vôtre, demandez une invitation à son responsable.",
          });
        }
        if (response.status === 422) return failure(progress, created, mapValidationErrors(error), 2);
        return failure(progress, `Votre compte est créé. ${GENERIC.unavailable}`, {}, 2);
      }
      const organization = (await response.json()) as { id: string };
      progress.organizationId = organization.id;
    }

    // 3. Premier établissement
    const response = await postJson(
      `/v1/organizations/${encodeURIComponent(progress.organizationId)}/establishments`,
      {
        name: values.establishment_name,
        kind: optional(values.establishment_kind),
        address_line1: values.address_line1,
        address_line2: optional(values.address_line2),
        postal_code: values.postal_code,
        city: values.city,
        access_instructions: optional(values.access_instructions),
      },
      accessToken,
    );
    if (!response.ok) {
      const error = await readApiError(response);
      const created =
        "Votre compte et votre entreprise sont créés. Corrigez l’adresse de l’établissement pour terminer.";
      if (response.status === 401) return failure(progress, GENERIC.sessionLost, {}, 3);
      if (error.code === "address_not_found") {
        return failure(progress, created, { address_line1: error.detail ?? FIELD_MESSAGES.address_line1 }, 3);
      }
      if (response.status === 422) {
        return failure(progress, created, mapValidationErrors(error, { name: "establishment_name", kind: "establishment_kind" }), 3);
      }
      return failure(progress, `Votre compte et votre entreprise sont créés. ${GENERIC.unavailable}`, {}, 3);
    }

    return { status: "done", message: "", fieldErrors: {}, step: 3, ...progress };
  } catch (error) {
    if (error instanceof ApiUnavailableError) {
      const prefix = progress.organizationId
        ? "Votre compte et votre entreprise sont créés. "
        : progress.accountCreated
          ? "Votre compte est créé. "
          : "";
      return failure(progress, `${prefix}${GENERIC.unavailable}`, {}, progress.accountCreated ? 2 : 1);
    }
    throw error;
  }
}
