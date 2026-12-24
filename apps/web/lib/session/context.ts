import "server-only";

import { cache } from "react";

import { cookies } from "next/headers";

import { NO_PLATFORM, type PlatformAccess } from "@/lib/admin/platform";
import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { ACTIVE_ORG_COOKIE, REFRESH_COOKIE, readAccessToken } from "@/lib/session/cookies";
import { validActiveId } from "@/lib/session/spaces";

// Contexte de session (docs/web/espaces.md) : lu une seule fois par requête, côté serveur uniquement.
// En rendu serveur, les cookies ne peuvent pas être réécrits : le renouvellement de session est fait
// avant, par proxy.ts.

export type Me = {
  id: string;
  email: string;
  email_verified: boolean;
  first_name: string;
  last_name: string;
  phone?: string | null;
  pending_legal_document_ids: string[];
  /** Compte créé par une équipe technicienne avec un mot de passe provisoire, pas encore changé (R14). */
  provisional_account?: boolean;
  /** Photo de profil déposée (dossier technicien ou compte), lue par /bff/compte/photo. */
  has_photo?: boolean;
};

export type MyOrganization = {
  id: string;
  type: "CUSTOMER" | "TECHNICIAN";
  status: string;
  legal_name: string;
  trade_name: string | null;
  /** Organisation technicienne : INDEPENDENT, COMPANY ou CHR (R14) ; `null` pour une organisation cliente. */
  technician_structure?: string | null;
  address_line1?: string | null;
  postal_code?: string | null;
  city?: string | null;
  role: string;
  permissions: string[];
};

export type SessionContext = {
  accessToken: string;
  me: Me;
  organizations: MyOrganization[];
  /** Organisation choisie (cookie `kitchn_org`) si elle figure encore dans `organizations`, sinon `null`. */
  activeOrganizationId: string | null;
  /** Rôles et permissions plateforme (équipe de Kitchn) ; vides pour les autres. */
  platform: PlatformAccess;
};

/** `null` sans session valable ; lève ApiUnavailableError si l'API ne répond pas. */
export const getSessionContext = cache(
  async (): Promise<SessionContext | null> => {
    const accessToken = await readAccessToken();
    if (!accessToken) {
      // proxy.ts a renouvelé la session ou effacé les cookies : s'il reste un refresh token, l'API n'a pas répondu.
      if ((await cookies()).has(REFRESH_COOKIE))
        throw new ApiUnavailableError("renouvellement de session impossible");
      return null;
    }
    const [meResponse, organizationsResponse, permissionsResponse] = await Promise.all([
      apiFetch("/v1/me", { accessToken }),
      apiFetch("/v1/me/organizations?limit=100", { accessToken }),
      apiFetch("/v1/me/permissions", { accessToken }),
    ]);
    if (meResponse.status === 401 || organizationsResponse.status === 401)
      return null;
    if (!meResponse.ok || !organizationsResponse.ok)
      throw new Error("Contexte de session indisponible");
    // Rôles plateforme : sans réponse, aucun (l'administration répond alors 404, les espaces restent utilisables).
    const platform: PlatformAccess = permissionsResponse.ok
      ? ((await permissionsResponse.json()) as { platform: PlatformAccess }).platform
      : NO_PLATFORM;
    const me = (await meResponse.json()) as Me;
    const organizations = (
      (await organizationsResponse.json()) as { items: MyOrganization[] }
    ).items;
    const activeOrganizationId = validActiveId(
      organizations,
      (await cookies()).get(ACTIVE_ORG_COOKIE)?.value,
    );
    return { accessToken, me, organizations, activeOrganizationId, platform };
  },
);
