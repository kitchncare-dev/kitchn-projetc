import type { Metadata } from "next";
import { Suspense } from "react";

import { PartsTabs } from "@/components/spare-parts/parts-tabs";
import { SparePartSearch, SparePartSearchSkeleton, readSparePartQuery } from "@/components/spare-parts/spare-part-search";
import { getTechnicianContext } from "@/lib/technician/context";
import { sellsSpareParts } from "@/lib/spare-parts/types";

// Pièces détachées (F31), onglet « Pièces » du technicien : les pièces que les services techniques des CHR proposent,
// en vignettes avec photo, les plus proches d'abord sur demande. Une vignette ouvre la fiche de la
// pièce (caractéristiques, lieu de retrait, « Y aller »).

export const metadata: Metadata = { title: "Pièces détachées" };

async function Parts({ searchParams }: { searchParams: PageProps<"/technicien/pieces">["searchParams"] }) {
  const context = await getTechnicianContext();
  if (!context) return null; // le layout a déjà redirigé
  const { session, organization } = context;
  return (
    <SparePartSearch
      base="/technicien/pieces"
      accessToken={session.accessToken}
      query={readSparePartQuery(await searchParams)}
      tabs={sellsSpareParts(organization) ? <PartsTabs current="find" /> : undefined}
      cards
    />
  );
}

export default function TechnicianPartsPage({ searchParams }: PageProps<"/technicien/pieces">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense fallback={<SparePartSearchSkeleton cards />}>
        <Parts searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
