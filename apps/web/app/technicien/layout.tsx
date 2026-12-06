import { Suspense, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";

import { OfflineBanner } from "@/components/offline/offline-banner";
import { ServiceWorker } from "@/components/offline/service-worker";
import { EmailVerificationBanner } from "@/components/site/email-verification-banner";
import { SpaceHeader } from "@/components/site/space-header";
import { OfflineProvider } from "@/lib/offline/provider";
import { getSessionContext } from "@/lib/session/context";

// Espace technicien (docs/web/espaces.md, docs/web/pages-technicien.md). La session est renouvelée avant,
// par proxy.ts ; ici, le contexte décide de l'accès.

const HOME = "/technicien/dossier";

async function TechnicianSpace({ children }: { children: ReactNode }) {
  const session = await getSessionContext();
  if (!session) redirect(`/connexion?suite=${encodeURIComponent(HOME)}`);
  // shortcut: une seule organisation technicienne par compte (indépendant) ; le sélecteur d'organisation
  // (/choisir-un-espace) et les documents légaux à accepter (/bienvenue) viendront avec ces pages.
  const organization = session.organizations.find(
    (item) => item.type === "TECHNICIAN",
  );
  if (!organization) notFound();

  return (
    <OfflineProvider ownerId={session.me.id}>
      <ServiceWorker />
      <SpaceHeader
        home={HOME}
        organization={organization.trade_name ?? organization.legal_name}
      />
      <OfflineBanner />
      {session.me.email_verified ? null : (
        <EmailVerificationBanner email={session.me.email} />
      )}
      {children}
    </OfflineProvider>
  );
}

function ShellFallback() {
  return <div aria-hidden="true" className="h-15 border-b border-border" />;
}

export default function TechnicianLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <>
      <Suspense fallback={<ShellFallback />}>
        <TechnicianSpace>{children}</TechnicianSpace>
      </Suspense>
    </>
  );
}
