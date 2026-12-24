import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { AdminBar } from "@/components/admin/admin-bar";
import { Toaster } from "@/components/ui/toaster";
import { isPlatformUser } from "@/lib/admin/platform";
import { getSessionContext } from "@/lib/session/context";

// Espace d'administration (docs/web/pages-admin.md, docs/web/espaces.md). proxy.ts répond déjà 404 sans rôle
// plateforme et impose le second facteur ; ce layout refait la première vérification (préchargements, qui
// ne passent pas par proxy.ts). En ligne seulement : ni cache de pages, ni file d'actions. L'API décide.

async function AdminShell({ children }: { children: ReactNode }) {
  const session = await getSessionContext();
  if (!session || !isPlatformUser(session.platform)) notFound();
  return (
    <>
      <AdminBar
        firstName={session.me.first_name}
        lastName={session.me.last_name}
        email={session.me.email}
        hasSpace={session.organizations.length > 0}
      />
      {children}
    </>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <Suspense fallback={<div aria-hidden="true" className="h-17 border-b border-border" />}>
        <AdminShell>{children}</AdminShell>
      </Suspense>
      {/* Confirmations des actions (useOnlineAction) : l'espace d'administration n'a pas le fournisseur hors ligne qui l'affiche ailleurs. */}
      <Toaster />
    </div>
  );
}
