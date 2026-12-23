"use server";

import { headers } from "next/headers";

import { browserHeaders } from "@/lib/api/browser-headers";
import {
  ApiUnavailableError,
  apiFetch,
  readApiError,
  type ApiErrorBody,
} from "@/lib/api/server";
import { getFreshAccessToken, storeSessionTokens } from "@/lib/session/cookies";
import type { DocumentType } from "@/lib/technician/dossier-actions";

import { ACCOUNT_MESSAGES } from "../_shared/account";
import {
  FIELD_MESSAGES,
  STEP_OF_FIELD,
  isStructure,
  type Structure,
  type TechnicianField,
  type TechnicianStep,
} from "./fields";

// Inscription d'un technicien (P03, F02, F10) : indépendant, société de réparation ou CHR (R14). Le serveur Next.js enchaîne les appels de l'API :
//   1. POST /v1/auth/register             compte et session
//   2. POST /v1/me/technician-profile     organisation TECHNICIAN / INDEPENDENT et dossier en brouillon
//   3. GET  /v1/technician-document-types justificatifs demandés (exigés, facultatifs, expiration)
// puis, depuis l'étape des justificatifs :
//   POST /v1/me/technician-profile/documents         dépôt (multipart)
//   POST /v1/me/technician-profile/documents/{id}/archive
//   POST /v1/me/technician-profile/submit           envoi du dossier à l'administration
// Rien n'est décidé ici : l'API contrôle le SIRET, les pièces exigées et les transitions du dossier.

export type SignupState = {
  status: "idle" | "error" | "profile_created";
  message: string;
  fieldErrors: Partial<Record<TechnicianField, string>>;
  step: TechnicianStep;
  accountCreated: boolean;
  email: string;
  documentTypes: DocumentType[];
};

const GENERIC = {
  unavailable:
    "Le service ne répond pas pour le moment. Réessayez dans quelques instants.",
  throttled: "Trop de tentatives. Patientez quelques minutes, puis réessayez.",
  invalid: "Certaines informations sont à corriger.",
  sessionLost:
    "Votre session a expiré. Connectez-vous pour terminer votre inscription.",
} as const;

type Values = Record<
  Exclude<TechnicianField, "accepted_legal_document_ids">,
  string
>;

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
    address_line1: text("address_line1"),
    address_line2: text("address_line2"),
    postal_code: text("postal_code").replace(/\s+/g, ""),
    city: text("city"),
    bio: text("bio"),
  };
}

/** Structure choisie à l'étape 2 ; indépendant par défaut. */
function structureOf(formData: FormData): Structure {
  const value = String(formData.get("structure") ?? "");
  return isStructure(value) ? value : "INDEPENDENT";
}

const optional = (value: string) => (value === "" ? undefined : value);

function failure(
  progress: Pick<SignupState, "accountCreated" | "email">,
  message: string,
  fieldErrors: SignupState["fieldErrors"] = {},
  fallbackStep: TechnicianStep = 1,
): SignupState {
  const steps = (Object.keys(fieldErrors) as TechnicianField[]).map(
    (field) => STEP_OF_FIELD[field],
  );
  return {
    status: "error",
    message,
    fieldErrors,
    step:
      steps.length > 0 ? (Math.min(...steps) as TechnicianStep) : fallbackStep,
    documentTypes: [],
    ...progress,
  };
}

function mapValidationErrors(error: ApiErrorBody): SignupState["fieldErrors"] {
  const result: SignupState["fieldErrors"] = {};
  for (const item of error.errors ?? []) {
    const field = item.field as TechnicianField;
    if (field in FIELD_MESSAGES) result[field] = FIELD_MESSAGES[field];
  }
  return result;
}

function isDocumentType(value: unknown): value is DocumentType {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.code === "string" &&
    typeof item.label === "string" &&
    typeof item.is_required === "boolean"
  );
}

async function loadDocumentTypes(accessToken: string): Promise<DocumentType[]> {
  const response = await apiFetch("/v1/technician-document-types", {
    accessToken,
  });
  if (!response.ok) return [];
  const body: unknown = await response.json();
  if (!Array.isArray(body)) return [];
  return body.filter(isDocumentType).map((item) => ({
    code: item.code,
    label: item.label,
    description: typeof item.description === "string" ? item.description : null,
    is_required: item.is_required,
    requires_expiry: item.requires_expiry === true,
  }));
}

/** Étapes 1 et 2 : compte, puis dossier de technicien indépendant. */
export async function signupTechnician(
  previous: SignupState,
  formData: FormData,
): Promise<SignupState> {
  const values = readValues(formData);
  const legalIds = formData
    .getAll("accepted_legal_document_ids")
    .map(String)
    .filter(Boolean);
  const progress = {
    accountCreated: previous.accountCreated,
    email: previous.accountCreated ? previous.email : values.email,
  };

  try {
    let accessToken: string | undefined;
    if (!progress.accountCreated) {
      if (legalIds.length === 0) {
        return failure(progress, GENERIC.invalid, {
          accepted_legal_document_ids: ACCOUNT_MESSAGES.legal_consent,
        });
      }
      const response = await apiFetch("/v1/auth/register", {
        method: "POST",
        headers: browserHeaders(await headers()),
        body: JSON.stringify({
          email: values.email,
          password: values.password,
          first_name: values.first_name,
          last_name: values.last_name,
          phone: optional(values.phone),
          accepted_legal_document_ids: legalIds,
          device: { type: "WEB" },
        }),
      });
      if (!response.ok) {
        const error = await readApiError(response);
        if (response.status === 429)
          return failure(progress, GENERIC.throttled);
        if (error.code === "email_taken") {
          return failure(progress, GENERIC.invalid, {
            email: ACCOUNT_MESSAGES.email_taken,
          });
        }
        if (
          error.code === "legal_acceptance_required" ||
          error.code === "unknown_legal_document"
        ) {
          return failure(progress, GENERIC.invalid, {
            accepted_legal_document_ids: ACCOUNT_MESSAGES.legal_changed,
          });
        }
        if (response.status === 422)
          return failure(progress, GENERIC.invalid, mapValidationErrors(error));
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

    // Dossier : le téléphone du compte sert aussi de téléphone professionnel (celui du propriétaire, pour une équipe).
    const response = await apiFetch("/v1/me/technician-profile", {
      method: "POST",
      accessToken,
      body: JSON.stringify({
        legal_name: values.legal_name,
        trade_name: optional(values.trade_name),
        siret: values.siret,
        address_line1: values.address_line1,
        address_line2: optional(values.address_line2),
        postal_code: values.postal_code,
        city: values.city,
        bio: optional(values.bio),
        phone: optional(values.phone),
        structure: structureOf(formData),
      }),
    });
    // Dossier déjà créé (nouvel envoi après une coupure) : on passe aux justificatifs.
    if (!response.ok) {
      const error = await readApiError(response);
      if (error.code !== "technician_profile_exists") {
        const created =
          "Votre compte est créé. Corrigez les informations de votre entreprise pour terminer.";
        if (response.status === 401)
          return failure(progress, GENERIC.sessionLost, {}, 2);
        if (error.code === "invalid_siret")
          return failure(progress, created, { siret: FIELD_MESSAGES.siret });
        if (error.code === "siret_taken") {
          return failure(progress, created, {
            siret:
              "Ce SIRET est déjà inscrit. Si c'est le vôtre, connectez-vous avec le compte qui l'a enregistré.",
          });
        }
        if (error.code === "address_not_found")
          return failure(progress, created, { address_line1: error.detail ?? FIELD_MESSAGES.address_line1 }, 2);
        if (response.status === 422)
          return failure(progress, created, mapValidationErrors(error), 2);
        return failure(
          progress,
          `Votre compte est créé. ${GENERIC.unavailable}`,
          {},
          2,
        );
      }
    }

    return {
      status: "profile_created",
      message: "",
      fieldErrors: {},
      step: 2,
      ...progress,
      documentTypes: await loadDocumentTypes(accessToken),
    };
  } catch (error) {
    if (error instanceof ApiUnavailableError) {
      const prefix = progress.accountCreated ? "Votre compte est créé. " : "";
      return failure(
        progress,
        `${prefix}${GENERIC.unavailable}`,
        {},
        progress.accountCreated ? 2 : 1,
      );
    }
    throw error;
  }
}
