import type { Metadata } from "next";
import { Suspense } from "react";

import { SparePartSearch, SparePartSearchSkeleton, readSparePartQuery } from "@/components/spare-parts/spare-part-search";
import { getSessionContext } from "@/lib/session/context";

// Pièces détachées (F31) vues d'un restaurateur : mêmes pièces que pour les techniciens, les plus récentes d'abord.

export const metadata: Metadata = { title: "Pièces détachées" };

async function Parts({ searchParams }: { searchParams: PageProps<"/pieces">["searchParams"] }) {
  const session = await getSessionContext();
  if (!session) return null; // le layout a déjà redirigé
  return <SparePartSearch base="/pieces" accessToken={session.accessToken} query={readSparePartQuery(await searchParams)} />;
}

export default function CustomerPartsPage({ searchParams }: PageProps<"/pieces">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Pièces détachées</h1>
          <p className="mt-2 max-w-prose text-muted-foreground">
            Pièces proposées par les services techniques des CHR. Appelez le contact pour la récupérer.
          </p>
        </div>
        <Suspense fallback={<SparePartSearchSkeleton />}>
          <Parts searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
