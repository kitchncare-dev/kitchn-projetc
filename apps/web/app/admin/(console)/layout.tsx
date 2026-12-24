import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { AdminNavProvider, AdminRail } from "@/components/admin/admin-nav";
import { FrontonSkeleton } from "@/components/ui/fronton";
import { ADMIN_SECURITY, ADMIN_VERIFICATION, can } from "@/lib/admin/platform";
import { fetchMfaStatus } from "@/lib/admin/platform-server";
import { ADMIN_SECTIONS } from "@/lib/admin/sections";
import { getSessionContext } from "@/lib/session/context";

// Pages de l'administration hors second facteur : elles exigent un second facteur activé et validé pour la
// session. proxy.ts le vérifie déjà, sauf quand la page est rendue par une redirection d'action serveur
// (connexion, par exemple) : d'où ce second contrôle. L'API l'exige de toute façon sur ses routes.
// La colonne de rubriques est posée ici : toute nouvelle page de la console l'a d'office.

async function MfaGate({ children }: { children: ReactNode }) {
  const session = await getSessionContext();
  const status = session ? await fetchMfaStatus(session.accessToken) : null;
  if (!session || !status?.enabled) redirect(ADMIN_SECURITY);
  if (!status.session_verified) redirect(ADMIN_VERIFICATION);
  const sections = ADMIN_SECTIONS.filter(({ permission }) => can(session.platform, permission));
  return (
    <AdminNavProvider sections={sections}>
      <div className="flex flex-1">
        <AdminRail
          sections={sections}
          firstName={session.me.first_name}
          lastName={session.me.last_name}
          email={session.me.email}
          hasSpace={session.organizations.length > 0}
        />
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </AdminNavProvider>
  );
}

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1">
          <div data-admin-rail aria-hidden="true" className="on-enamel hidden w-60 shrink-0 border-r border-border lg:block" />
          <div className="flex flex-1 flex-col">
            <FrontonSkeleton />
          </div>
        </div>
      }
    >
      <MfaGate>{children}</MfaGate>
    </Suspense>
  );
}
