import "server-only";

import { notFound } from "next/navigation";

import { can } from "@/lib/admin/platform";
import { getSessionContext } from "@/lib/session/context";

/** Session d'une page de l'administration qui exige `permission` ; sinon la page 404 (rien n'est révélé). */
export async function requirePlatform(permission: string) {
  const session = await getSessionContext();
  if (!session || !can(session.platform, permission)) notFound();
  return session;
}
