import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { ADMIN_SECURITY, ADMIN_VERIFICATION } from "@/lib/admin/platform";
import { fetchMfaStatus } from "@/lib/admin/platform-server";
import { getSessionContext } from "@/lib/session/context";

// Pages de l'administration hors second facteur : elles exigent un second facteur activé et validé pour la
// session. proxy.ts le vérifie déjà, sauf quand la page est rendue par une redirection d'action serveur
// (connexion, par exemple) : d'où ce second contrôle. L'API l'exige de toute façon sur ses routes.

async function MfaGate({ children }: { children: ReactNode }) {
  const session = await getSessionContext();
  const status = session ? await fetchMfaStatus(session.accessToken) : null;
  if (!status?.enabled) redirect(ADMIN_SECURITY);
  if (!status.session_verified) redirect(ADMIN_VERIFICATION);
  return children;
}

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div aria-hidden="true" className="mx-auto mt-12 h-64 w-full max-w-2xl animate-pulse rounded-md bg-muted" />}>
      <MfaGate>{children}</MfaGate>
    </Suspense>
  );
}
