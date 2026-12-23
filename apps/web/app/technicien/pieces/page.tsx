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
    <>
      {sellsSpareParts(organization) ? <PartsTabs current="find" /> : null}
      <SparePartSearch
        base="/technicien/pieces"
        accessToken={session.accessToken}
        query={readSparePartQuery(await searchParams)}
        cards
      />
    </>
  );
}

export default function TechnicianPartsPage({ searchParams }: PageProps<"/technicien/pieces">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Pièces détachées</h1>
          <p className="mt-2 max-w-prose text-muted-foreground">
            Pièces proposées par les services techniques des CHR. Appelez le contact pour la récupérer.
          </p>
        </div>
        <Suspense fallback={<SparePartSearchSkeleton cards />}>
          <Parts searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
