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
import { CHOOSE_SPACE, FIRST_PASSWORD, WELCOME, spaceAccess } from "@/lib/session/spaces";
import { getCoverage, getOnlineStatus } from "@/lib/technician/context";
import { hasMyPhoto } from "@/lib/technician/my-photo";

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
  const session = await getSessionContext();
  if (!session) redirect(`/connexion?suite=${encodeURIComponent(HOME)}`);
  const suite = `?suite=${encodeURIComponent(HOME)}`;
  // Compte ajouté par une équipe : choisir son mot de passe avant tout (l'API refuse le reste).
  if (session.me.provisional_account) redirect(`${FIRST_PASSWORD}${suite}`);
  // Documents légaux à accepter : /bienvenue d'abord (docs/web/espaces.md).
  if (session.me.pending_legal_document_ids.length > 0) redirect(`${WELCOME}${suite}`);
  // Même règle que getTechnicianContext, utilisé par les pages : organisation active, ou seule technicienne.
  const access = spaceAccess(session.organizations, session.activeOrganizationId, "TECHNICIAN");
  if (access.kind === "choose") redirect(`${CHOOSE_SPACE}${suite}`);
  if (access.kind === "none") {
    // Sans organisation : premiers pas ; avec une organisation cliente seulement : page introuvable.
    if (session.organizations.length === 0) redirect(WELCOME);
    notFound();
  }
  const { organization } = access;
  const [coverage, online, unread, hasPhoto] = await Promise.all([
    getCoverage(session.accessToken),
    getOnlineStatus(session.accessToken),
    unreadCount(session.accessToken),
    hasMyPhoto(session),
  ]);
  const canOperate = coverage?.readiness.can_operate ?? false;

  return (
    <OfflineProvider ownerId={session.me.id}>
      <ServiceWorker />
      <TopBar
        firstName={session.me.first_name}
        lastName={session.me.last_name}
        email={session.me.email}
        hasPhoto={hasPhoto}
        organization={organization.trade_name ?? organization.legal_name}
        ownerId={session.me.id}
        unreadCount={unread}
        nav={<SpaceNav space="technician" placement="top" />}
        actions={canOperate && online ? <OnlineToggle initial={online} /> : null}
        canSwitchSpace={session.organizations.length > 1}
        accountHref="/technicien/compte"
        notificationsHref="/technicien/notifications"
        adminLink={session.platform.roles.length > 0}
      />
      <OfflineBanner />
      {session.me.email_verified ? null : <EmailVerificationBanner userId={session.me.id} />}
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
