import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";

import { fetchEstablishments } from "@/lib/customer/establishments-server";
import type { Establishment } from "@/lib/customer/establishments";
import { ACTIVE_ESTABLISHMENT_COOKIE } from "@/lib/session/cookies";
import type { MyOrganization, SessionContext } from "@/lib/session/context";

// Établissement courant (demande du propriétaire, 2026-12-23) : un restaurateur qui en a plusieurs travaille sur un
// seul à la fois et en change depuis le menu de son profil. « Équipements » ne montre que celui-là. Le cookie n'est
// qu'une préférence : seul un établissement renvoyé par l'API (donc accessible) est retenu, sinon le premier.

export type EstablishmentChoice = { establishments: Establishment[]; current: Establishment | null };

const load = cache(async (accessToken: string, organizationId: string): Promise<EstablishmentChoice> => {
  const page = await fetchEstablishments(accessToken, organizationId, false);
  const establishments = (page?.items ?? []).filter((item) => !item.archived_at);
  const chosen = (await cookies()).get(ACTIVE_ESTABLISHMENT_COOKIE)?.value;
  return {
    establishments,
    current: establishments.find((item) => item.id === chosen) ?? establishments[0] ?? null,
  };
});

/** Établissements accessibles et établissement courant, lus une fois par requête (layout et pages). */
export async function currentEstablishment(
  session: SessionContext,
  organization: MyOrganization,
): Promise<EstablishmentChoice> {
  if (!organization.permissions.includes("establishment.read")) return { establishments: [], current: null };
  return load(session.accessToken, organization.id);
}
