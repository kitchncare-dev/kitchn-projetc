import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { SparePartSearch, SparePartSearchSkeleton, readSparePartQuery } from "@/components/spare-parts/spare-part-search";
import { getTechnicianContext } from "@/lib/technician/context";
import { sellsSpareParts } from "@/lib/spare-parts/types";

// Pièces détachées (F31), onglet « Pièces » du technicien : les pièces que les services techniques des CHR proposent,
// en vignettes avec photo, les plus proches de votre zone d'intervention d'abord. Une vignette ouvre la fiche de la
// pièce (caractéristiques, lieu de retrait, « Y aller »).

export const metadata: Metadata = { title: "Pièces détachées" };

async function Parts({ searchParams }: { searchParams: PageProps<"/technicien/pieces">["searchParams"] }) {
  const context = await getTechnicianContext();
  if (!context) return null; // le layout a déjà redirigé
  const { session, organization } = context;
  return (
    <>
      {sellsSpareParts(organization) ? (
        <Link href="/technicien/pieces/gerer" className="self-start font-medium text-primary underline underline-offset-4">
          Gérer les pièces de votre service
        </Link>
      ) : null}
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
            Pièces proposées par les services techniques des CHR, les plus proches de votre zone d&apos;abord. Appelez le
            contact pour la récupérer.
          </p>
        </div>
        <Suspense fallback={<SparePartSearchSkeleton cards />}>
          <Parts searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
