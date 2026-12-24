import type { Metadata } from "next";
import { Suspense } from "react";

import { SparePartSearch, SparePartSearchSkeleton, readSparePartQuery } from "@/components/spare-parts/spare-part-search";
import { currentEstablishment } from "@/lib/customer/current-establishment";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

// Pièces détachées (F31) vues d'un restaurateur : mêmes pièces que pour les techniciens, distances depuis
// l'établissement courant (menu du profil).

export const metadata: Metadata = { title: "Pièces détachées" };

async function Parts({ searchParams }: { searchParams: PageProps<"/pieces">["searchParams"] }) {
  const session = await getSessionContext();
  if (!session) return null; // le layout a déjà redirigé
  const organization = customerOrganization(session);
  const current = organization ? (await currentEstablishment(session, organization)).current : null;
  return (
    <SparePartSearch
      base="/pieces"
      accessToken={session.accessToken}
      query={readSparePartQuery(await searchParams)}
      fromEstablishment={current ? { id: current.id, name: current.name } : undefined}
    />
  );
}

export default function CustomerPartsPage({ searchParams }: PageProps<"/pieces">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense fallback={<SparePartSearchSkeleton />}>
        <Parts searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
