import "server-only";

import type { MyOrganization, SessionContext } from "@/lib/session/context";

/**
 * Organisation cliente sur laquelle travaille l'espace restaurateur.
 * shortcut: l'organisation active (cookie `kitchn_org`, page /choisir-un-espace, docs/web/espaces.md) n'est pas
 * encore codée : la première organisation cliente est prise.
 */
export function customerOrganization(
  session: SessionContext,
): MyOrganization | undefined {
  return session.organizations.find((item) => item.type === "CUSTOMER");
}
