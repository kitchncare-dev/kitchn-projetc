import { Suspense, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";

import { OfflineBanner } from "@/components/offline/offline-banner";
import { ServiceWorker } from "@/components/offline/service-worker";
import { EmailVerificationBanner } from "@/components/site/email-verification-banner";
import { SpaceNav } from "@/components/space/space-nav";
import { TopBar } from "@/components/space/top-bar";
import { OnlineToggle } from "@/components/technician/online-toggle";
import type { UnreadCount } from "@/lib/customer/notifications";
import { fetchUnreadCount } from "@/lib/customer/notifications-server";
import { OfflineProvider } from "@/lib/offline/provider";
import { getSessionContext } from "@/lib/session/context";
import { getCoverage, getOnlineStatus, getTechnicianContext } from "@/lib/technician/context";

// Espace technicien (docs/web/espaces.md, docs/web/pages-technicien.md). La session est renouvelée avant,
// par proxy.ts ; ici, le contexte décide de l'accès. L'interrupteur « En ligne » n'apparaît qu'une fois le
// dossier accepté (l'API dit `can_operate`).

const HOME = "/technicien";

async function unreadCount(accessToken: string): Promise<UnreadCount | null> {
  try {
    return await fetchUnreadCount(accessToken);
  } catch {
    return null;
  }
}

async function TechnicianSpace({ children }: { children: ReactNode }) {
  const context = await getTechnicianContext();
  if (!context) {
    // Sans session : connexion ; avec une session sans organisation technicienne : page introuvable.
    if (!(await getSessionContext())) redirect(`/connexion?suite=${encodeURIComponent(HOME)}`);
    notFound();
  }
  const { session, organization } = context;
  const [coverage, online, unread] = await Promise.all([
    getCoverage(session.accessToken),
    getOnlineStatus(session.accessToken),
    unreadCount(session.accessToken),
  ]);
  const canOperate = coverage?.readiness.can_operate ?? false;

  return (
    <OfflineProvider ownerId={session.me.id}>
      <ServiceWorker />
      <TopBar
        firstName={session.me.first_name}
        lastName={session.me.last_name}
        email={session.me.email}
        organization={organization.trade_name ?? organization.legal_name}
        ownerId={session.me.id}
        unreadCount={unread}
        nav={<SpaceNav space="technician" placement="top" />}
        actions={canOperate && online ? <OnlineToggle initial={online.online} /> : null}
        accountHref="/technicien/profil"
        notificationsHref="/technicien/notifications"
      />
      <OfflineBanner />
      {session.me.email_verified ? null : <EmailVerificationBanner email={session.me.email} />}
      {children}
      <SpaceNav space="technician" placement="bottom" />
    </OfflineProvider>
  );
}

function ShellFallback() {
  return <div aria-hidden="true" className="h-17 border-b border-border" />;
}

export default function TechnicianLayout({ children }: { children: ReactNode }) {
  return (
    // Place réservée sous le contenu pour la barre de navigation fixe du téléphone.
    <div className="flex flex-1 flex-col pb-16 md:pb-0">
      <Suspense fallback={<ShellFallback />}>
        <TechnicianSpace>{children}</TechnicianSpace>
      </Suspense>
    </div>
  );
}
