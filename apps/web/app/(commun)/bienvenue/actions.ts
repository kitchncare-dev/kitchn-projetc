"use server";

import { redirect } from "next/navigation";

import { ApiUnavailableError, apiFetch, readApiError } from "@/lib/api/server";
import { safeNextPath } from "@/lib/safe-redirect";
import { getFreshAccessToken, storeActiveOrganization } from "@/lib/session/cookies";
import { SPACE_HOME, WELCOME, type OrganizationType } from "@/lib/session/spaces";

// Premiers pas (P10, docs/web/pages-communes.md ; F02, F04). Le serveur Next.js relaie à l'API sans rien
// décider : versions à accepter, validité et destinataire des invitations sont contrôlés par l'API.
// Ces actions engagent la personne ou préviennent quelqu'un : elles se confirment en ligne (ADR 0013).

export type WelcomeResult = { ok: true } | { ok: false; message: string };

const MESSAGES = {
  unavailable: "Le service ne répond pas pour le moment. Réessayez dans quelques instants.",
  sessionLost: "Votre session a expiré. Connectez-vous, puis réessayez.",
  legalChanged:
    "Les conditions d'utilisation viennent d'être mises à jour. Rechargez la page pour lire la nouvelle version.",
  invitationGone:
    "Cette invitation n'est plus valable : elle a expiré, a été annulée ou a déjà reçu une réponse.",
} as const;

const failure = (message: string): WelcomeResult => ({ ok: false, message });

async function post(path: string, accessToken: string, body?: unknown) {
  return apiFetch(path, {
    method: "POST",
    accessToken,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Message d'un refus de l'API (en français), ou message générique. */
async function refusal(response: Response, notFound: string): Promise<WelcomeResult> {
  if (response.status === 401) return failure(MESSAGES.sessionLost);
  if (response.status >= 500 || response.status === 429) return failure(MESSAGES.unavailable);
  if (response.status === 404) return failure(notFound);
  const error = await readApiError(response);
  return failure(error.detail ?? MESSAGES.unavailable);
}

/** Adresse de retour après les premiers pas : une page du site, jamais /bienvenue elle-même. */
function nextAfterWelcome(suite: string): string {
  const next = safeNextPath(suite, WELCOME);
  return next.startsWith(WELCOME) ? WELCOME : next;
}

/** « Accepter » : enregistre l'acceptation des versions en vigueur, puis l'étape suivante ou l'adresse de retour. */
export async function acceptLegalDocuments(ids: string[], suite: string): Promise<WelcomeResult> {
  const accessToken = await getFreshAccessToken();
  if (!accessToken) return failure(MESSAGES.sessionLost);
  try {
    const response = await post("/v1/me/legal-acceptances", accessToken, {
      legal_document_ids: ids.map(String),
    });
    if (!response.ok) {
      const error = await readApiError(response.clone());
      if (error.code === "unknown_legal_document" || response.status === 422)
        return failure(MESSAGES.legalChanged);
      return refusal(response, MESSAGES.legalChanged);
    }
  } catch (error) {
    if (error instanceof ApiUnavailableError) return failure(MESSAGES.unavailable);
    throw error;
  }
  // /bienvenue repart des données à jour : étape suivante, ou accueil de l'espace s'il n'y a plus rien à faire.
  redirect(nextAfterWelcome(suite));
}

/** « Rejoindre » : devient membre, l'organisation devient active, puis accueil de son espace. */
export async function joinInvitation(id: string): Promise<WelcomeResult> {
  const accessToken = await getFreshAccessToken();
  if (!accessToken) return failure(MESSAGES.sessionLost);
  let destination = "/";
  try {
    const response = await post(`/v1/invitations/${encodeURIComponent(id)}/accept`, accessToken);
    if (!response.ok) return refusal(response, MESSAGES.invitationGone);
    const invitation = (await response.json()) as { organization_id: string };

    // Le type de l'organisation (donc l'espace) vient de la liste de ses organisations, relue après l'adhésion.
    const organizations = await apiFetch("/v1/me/organizations?limit=100", { accessToken });
    if (organizations.ok) {
      const { items } = (await organizations.json()) as { items: { id: string; type: string }[] };
      const joined = items.find((item) => item.id === invitation.organization_id);
      if (joined) {
        await storeActiveOrganization(joined.id);
        destination = SPACE_HOME[joined.type as OrganizationType] ?? "/";
      }
    }
  } catch (error) {
    if (error instanceof ApiUnavailableError) return failure(MESSAGES.unavailable);
    throw error;
  }
  redirect(destination);
}

/** « Refuser » : l'invitation disparaît de la liste. */
export async function declineInvitation(id: string): Promise<WelcomeResult> {
  const accessToken = await getFreshAccessToken();
  if (!accessToken) return failure(MESSAGES.sessionLost);
  try {
    const response = await post(`/v1/invitations/${encodeURIComponent(id)}/decline`, accessToken);
    if (!response.ok) return refusal(response, MESSAGES.invitationGone);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiUnavailableError) return failure(MESSAGES.unavailable);
    throw error;
  }
}
