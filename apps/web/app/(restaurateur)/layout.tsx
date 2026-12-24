import { Suspense, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";

import { SpaceNav } from "@/components/space/space-nav";
import { OfflineBanner } from "@/components/offline/offline-banner";
import { ServiceWorker } from "@/components/offline/service-worker";
import { TopBar } from "@/components/space/top-bar";
import { EmailVerificationBanner } from "@/components/site/email-verification-banner";
import { currentEstablishment } from "@/lib/customer/current-establishment";
import type { UnreadCount } from "@/lib/customer/notifications";
import { fetchUnreadCount } from "@/lib/customer/notifications-server";
import { OfflineProvider } from "@/lib/offline/provider";
import { getSessionContext, type MyOrganization, type SessionContext } from "@/lib/session/context";
import { CHOOSE_SPACE, WELCOME, spaceAccess } from "@/lib/session/spaces";
import { hasMyPhoto } from "@/lib/technician/my-photo";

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

/** Établissements du menu du profil ; aucun si l'API ne répond pas (la page reste utilisable). */
async function establishmentChoice(session: SessionContext, organization: MyOrganization) {
  try {
    const { establishments, current } = await currentEstablishment(session, organization);
    return { items: establishments.map(({ id, name }) => ({ id, name })), currentId: current?.id ?? null };
  } catch {
    return { items: [], currentId: null };
  }
}

async function CustomerSpace({ children }: { children: ReactNode }) {
  const session = await getSessionContext();
  if (!session) redirect(`/connexion?suite=${encodeURIComponent(HOME)}`);
  const suite = `?suite=${encodeURIComponent(HOME)}`;
  // Documents légaux à accepter : /bienvenue d'abord (docs/web/espaces.md).
  if (session.me.pending_legal_document_ids.length > 0) redirect(`${WELCOME}${suite}`);
  const access = spaceAccess(session.organizations, session.activeOrganizationId, "CUSTOMER");
  if (access.kind === "choose") redirect(`${CHOOSE_SPACE}${suite}`);
  if (access.kind === "none") {
    if (session.organizations.length === 0) redirect(WELCOME);
    notFound();
  }
  const { organization } = access;
  const [unread, choice, hasPhoto] = await Promise.all([
    unreadCount(session.accessToken),
    establishmentChoice(session, organization),
    hasMyPhoto(session),
  ]);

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
        nav={<SpaceNav placement="top" />}
        canSwitchSpace={session.organizations.length > 1}
        organizationLinks
        establishments={choice.items}
        currentEstablishmentId={choice.currentId}
        adminLink={session.platform.roles.length > 0}
      />
      <OfflineBanner />
      {session.me.email_verified ? null : (
        <EmailVerificationBanner userId={session.me.id} />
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
