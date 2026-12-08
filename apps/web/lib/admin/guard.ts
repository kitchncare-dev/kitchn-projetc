import "server-only";

import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { can } from "@/lib/admin/platform";
import { getSessionContext } from "@/lib/session/context";

/** Session d'une page de l'administration qui exige `permission` ; sinon la page 404 (rien n'est révélé). */
export async function requirePlatform(permission: string) {
  const session = await getSessionContext();
  if (!session || !can(session.platform, permission)) notFound();
  return session;
}

/**
 * Enveloppe d'une rubrique : rien de la page (titre compris) n'est rendu sans `permission`. À placer dans un
 * `Suspense`, car la page statique est envoyée avant la vérification. La session est mise en cache par
 * requête, donc la relire ici ne coûte rien.
 */
export async function PlatformGate({ permission, children }: { permission: string; children: ReactNode }) {
  await requirePlatform(permission);
  return children;
}
