import "server-only";

import { createHash } from "node:crypto";

import { cookies } from "next/headers";

import { getSessionContext } from "@/lib/session/context";
import { ACTIVE_ORG_COOKIE } from "@/lib/session/cookies";
import { customerOrganization } from "@/lib/session/organizations";

// Organisation cliente des lectures /bff. Les écrans ouverts relisent souvent : l'organisation et ses permissions
// sont gardées 60 s par session, au lieu de trois appels à l'API avant chaque lecture. Ce n'est qu'un choix
// d'adresse : l'API revérifie les droits à chaque lecture, un retard n'ouvre aucun accès. Une réponse négative
// (aucune organisation, permission absente) n'est jamais gardée, pour voir tout de suite un droit accordé.
// Les pages, elles, relisent toujours le contexte complet.

export type CustomerOrganization = NonNullable<ReturnType<typeof customerOrganization>>;

const TTL_MS = 60_000;
const MAX_ENTRIES = 1_000;
const known = new Map<string, { organization: CustomerOrganization; expiresAt: number }>();

/** `null` : session refusée par l'API ; `undefined` : aucune organisation cliente. */
export async function readCustomerOrganization(
  accessToken: string,
  permission: string | null,
): Promise<CustomerOrganization | null | undefined> {
  // Empreinte du jeton, jamais le jeton lui-même ; l'organisation choisie fait partie de la clé
  const active = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value ?? "";
  const key = createHash("sha256").update(`${accessToken}\n${active}`).digest("base64");
  const entry = known.get(key);
  if (entry && entry.expiresAt > Date.now() && (!permission || entry.organization.permissions.includes(permission)))
    return entry.organization;
  known.delete(key);

  const session = await getSessionContext();
  if (!session) return null;
  const organization = customerOrganization(session);
  if (!organization || (permission && !organization.permissions.includes(permission))) return organization;
  // Borné : la plus ancienne entrée sort (ordre d'insertion)
  if (known.size >= MAX_ENTRIES) known.delete(known.keys().next().value as string);
  known.set(key, { organization, expiresAt: Date.now() + TTL_MS });
  return organization;
}
