import type { Metadata } from "next";
import { Suspense } from "react";

import { FinanceSkeleton, FinanceView } from "@/components/finances/finance-view";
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
    return <p className="text-muted-foreground">Votre rôle ne donne pas accès aux demandes.</p>;
  const initial = await fetchCustomerFinances(session.accessToken, organization.id).catch(() => null);
  return <FinanceView side="customer" ownerId={`${organization.id}/${session.me.id}`} initial={initial} />;
}

export default function FinancesPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
        <h1 className="text-3xl font-bold tracking-tight">Finances</h1>
        <Suspense fallback={<FinanceSkeleton />}>
          <Content />
        </Suspense>
      </div>
    </main>
  );
}
