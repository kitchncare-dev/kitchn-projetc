import type { Metadata } from "next";
import { Suspense } from "react";

import { FinanceView } from "@/components/finances/finance-view";
import { PageSkeleton } from "@/components/ui/fronton";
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
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense fallback={<PageSkeleton title="Finances" action tabs />}>
        <Content />
      </Suspense>
    </main>
  );
}
