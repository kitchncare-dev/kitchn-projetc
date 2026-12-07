"use server";

import { redirect } from "next/navigation";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { safeNextPath } from "@/lib/safe-redirect";
import { getFreshAccessToken, storeActiveOrganization } from "@/lib/session/cookies";
import { SPACE_HOME, spaceOfPath, type OrganizationType } from "@/lib/session/spaces";

// « Ouvrir » (P11, F04) : seule façon de poser le cookie `kitchn_org` (docs/web/espaces.md). L'identifiant reçu
// du navigateur n'est accepté que s'il figure dans la liste des organisations renvoyée par l'API.

export type OpenSpaceResult = { ok: false; message: string };

const MESSAGES = {
  unavailable: "Le service ne répond pas pour le moment. Réessayez dans quelques instants.",
  sessionLost: "Votre session a expiré. Connectez-vous, puis réessayez.",
  gone: "Vous ne faites plus partie de cette organisation. Rechargez la page.",
} as const;

export async function openSpace(organizationId: string, suite: string): Promise<OpenSpaceResult> {
  const accessToken = await getFreshAccessToken();
  if (!accessToken) return { ok: false, message: MESSAGES.sessionLost };
  let organization: { id: string; type: string } | undefined;
  try {
    const response = await apiFetch("/v1/me/organizations?limit=100", { accessToken });
    if (response.status === 401) return { ok: false, message: MESSAGES.sessionLost };
    if (!response.ok) return { ok: false, message: MESSAGES.unavailable };
    const { items } = (await response.json()) as { items: { id: string; type: string }[] };
    organization = items.find((item) => item.id === organizationId);
  } catch (error) {
    if (error instanceof ApiUnavailableError) return { ok: false, message: MESSAGES.unavailable };
    throw error;
  }
  if (!organization) return { ok: false, message: MESSAGES.gone };

  await storeActiveOrganization(organization.id);
  const type = organization.type as OrganizationType;
  // L'adresse demandée seulement si elle appartient à l'espace ouvert ; sinon l'accueil de cet espace.
  const next = safeNextPath(suite, "");
  redirect(next && spaceOfPath(next) === type ? next : (SPACE_HOME[type] ?? "/"));
}
