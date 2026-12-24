import type { Metadata } from "next";
import { Suspense } from "react";

import { FinanceView } from "@/components/finances/finance-view";
import { Fronton, PageBody, PageSkeleton } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { fetchCustomerFinances } from "@/lib/finances/server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

// Finances du restaurateur (R40, F17) : dépenses du mois des établissements accessibles.

export const metadata: Metadata = { title: "Finances" };

async function Content() {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  if (!organization.permissions.includes("request.read"))
    return (
      <>
        <Fronton title="Finances" />
        <PageBody>
          <Notice tone="plain">Votre rôle ne donne pas accès aux demandes.</Notice>
        </PageBody>
      </>
    );
  const initial = await fetchCustomerFinances(session.accessToken, organization.id).catch(() => null);
  return <FinanceView side="customer" ownerId={`${organization.id}/${session.me.id}`} initial={initial} />;
}

export default function FinancesPage() {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense fallback={<PageSkeleton title="Finances" action tabs />}>
        <Content />
      </Suspense>
    </main>
  );
}
