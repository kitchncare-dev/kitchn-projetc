import { Suspense, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";

import { EmailVerificationBanner } from "@/components/site/email-verification-banner";
import { SpaceHeader } from "@/components/site/space-header";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

// Espace restaurateur (docs/web/espaces.md, docs/web/pages-restaurateur.md). La session est renouvelée avant,
// par proxy.ts ; ici, le contexte décide de l'accès.

const HOME = "/demandes";

async function CustomerSpace({ children }: { children: ReactNode }) {
  const session = await getSessionContext();
  if (!session) redirect(`/connexion?suite=${encodeURIComponent(HOME)}`);
  const organization = customerOrganization(session);
  if (!organization) notFound();

  return (
    <>
      <SpaceHeader
        home={HOME}
        organization={organization.trade_name ?? organization.legal_name}
      />
      {session.me.email_verified ? null : (
        <EmailVerificationBanner email={session.me.email} />
      )}
      {children}
    </>
  );
}

function ShellFallback() {
  return <div aria-hidden="true" className="h-15 border-b border-border" />;
}

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <CustomerSpace>{children}</CustomerSpace>
    </Suspense>
  );
}
