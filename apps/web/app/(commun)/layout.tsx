import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";

import { SpaceHeader } from "@/components/site/space-header";
import { OfflineProvider } from "@/lib/offline/provider";
import { getSessionContext } from "@/lib/session/context";

// Pages communes des premiers pas (docs/web/pages-communes.md, P10 et P11) : une session suffit, sans
// organisation. En-tête réduit (logo et « Se déconnecter ») : aucun espace n'est encore ouvert.

async function CommonShell({ children }: { children: ReactNode }) {
  const session = await getSessionContext();
  // Sans adresse de retour : après la connexion, l'accueil choisit lui-même /bienvenue ou /choisir-un-espace.
  if (!session) redirect("/connexion");
  return (
    <OfflineProvider ownerId={session.me.id}>
      <SpaceHeader home="/" organization={`${session.me.first_name} ${session.me.last_name}`} />
      {children}
    </OfflineProvider>
  );
}

function ShellFallback() {
  return <div aria-hidden="true" className="h-15 border-b border-border" />;
}

export default function CommonLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <Suspense fallback={<ShellFallback />}>
        <CommonShell>{children}</CommonShell>
      </Suspense>
    </div>
  );
}
