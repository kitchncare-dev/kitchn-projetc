import { Suspense, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";

import { SpaceNav } from "@/components/space/space-nav";
import { OfflineBanner } from "@/components/offline/offline-banner";
import { ServiceWorker } from "@/components/offline/service-worker";
import { TopBar } from "@/components/space/top-bar";
import { EmailVerificationBanner } from "@/components/site/email-verification-banner";
import type { UnreadCount } from "@/lib/customer/notifications";
import { fetchUnreadCount } from "@/lib/customer/notifications-server";
import { OfflineProvider } from "@/lib/offline/provider";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

// Espace restaurateur (docs/web/espaces.md, docs/web/pages-restaurateur.md). La session est renouvelée avant,
// par proxy.ts ; ici, le contexte décide de l'accès.

const HOME = "/accueil";

/** Pastille de la cloche ; `null` si l'API ne répond pas (la page reste utilisable). */
async function unreadCount(accessToken: string): Promise<UnreadCount | null> {
  try {
    return await fetchUnreadCount(accessToken);
  } catch {
    return null;
  }
}

async function CustomerSpace({ children }: { children: ReactNode }) {
  const session = await getSessionContext();
  if (!session) redirect(`/connexion?suite=${encodeURIComponent(HOME)}`);
  const organization = customerOrganization(session);
  if (!organization) notFound();

  return (
    <OfflineProvider ownerId={session.me.id}>
      <ServiceWorker />
      <TopBar
        firstName={session.me.first_name}
        lastName={session.me.last_name}
        email={session.me.email}
        organization={organization.trade_name ?? organization.legal_name}
        ownerId={session.me.id}
        unreadCount={await unreadCount(session.accessToken)}
        nav={<SpaceNav placement="top" />}
      />
      <OfflineBanner />
      {session.me.email_verified ? null : (
        <EmailVerificationBanner email={session.me.email} />
      )}
      {children}
      <SpaceNav placement="bottom" />
    </OfflineProvider>
  );
}

function ShellFallback() {
  return <div aria-hidden="true" className="h-17 border-b border-border" />;
}

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    // Place réservée sous le contenu pour la barre de navigation fixe du téléphone.
    <div className="flex flex-1 flex-col pb-16 md:pb-0">
      <Suspense fallback={<ShellFallback />}>
        <CustomerSpace>{children}</CustomerSpace>
      </Suspense>
    </div>
  );
}
