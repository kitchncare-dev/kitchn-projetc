import type { Metadata } from "next";
import { Suspense } from "react";

import { FinanceSkeleton, FinanceView } from "@/components/finances/finance-view";
import { fetchTechnicianFinances } from "@/lib/finances/server";
import { getTechnicianContext } from "@/lib/technician/context";

// Finances du technicien (T20, F17) : recettes du mois, payé par le client ou perçu (après commission).

export const metadata: Metadata = { title: "Finances" };

async function Content() {
  const context = await getTechnicianContext();
  if (!context) return null; // le layout a déjà redirigé
  const { session } = context;
  const initial = await fetchTechnicianFinances(session.accessToken).catch(() => null);
  return <FinanceView side="technician" ownerId={session.me.id} initial={initial} />;
}

export default function TechnicianFinancesPage() {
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
