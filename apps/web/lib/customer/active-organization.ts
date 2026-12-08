import "server-only";

import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

/** Organisation cliente active de la session (jamais fournie par le navigateur) ; `undefined` sans session. */
export async function getActiveCustomerOrganizationId(): Promise<string | undefined> {
  const session = await getSessionContext();
  return session ? customerOrganization(session)?.id : undefined;
}
