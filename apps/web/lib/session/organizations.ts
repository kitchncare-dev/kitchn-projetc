import "server-only";

import type { MyOrganization, SessionContext } from "@/lib/session/context";
import { spaceAccess } from "@/lib/session/spaces";

/**
 * Organisation cliente sur laquelle travaille l'espace restaurateur : l'organisation active si elle est cliente,
 * sinon la seule organisation cliente. `undefined` s'il n'y en a pas, ou s'il y en a plusieurs sans choix
 * (le layout de l'espace renvoie alors à /choisir-un-espace).
 */
export function customerOrganization(
  session: SessionContext,
): MyOrganization | undefined {
  const access = spaceAccess(session.organizations, session.activeOrganizationId, "CUSTOMER");
  return access.kind === "ok" ? access.organization : undefined;
}
