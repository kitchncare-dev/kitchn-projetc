import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import { TeamUnavailable } from "@/components/technician/team-unavailable";
import { BackLink, FormSkeleton, Fronton, PageBody } from "@/components/ui/fronton";
import { fetchPickup } from "@/lib/spare-parts/pickup-server";
import { fetchSparePartIntegration } from "@/lib/spare-parts/server";
import { sellsSpareParts } from "@/lib/spare-parts/types";
import { getTechnicianContext } from "@/lib/technician/context";

import { ImportView } from "./import-view";

// Import d'un fichier et synchronisation du logiciel de stock (F31, R28) : le CHR envoie ses pièces, on ne va jamais
// les lire chez lui. Une pièce déjà présente ne reçoit que sa quantité et son prix ; aucune n'est retirée.

export const metadata: Metadata = { title: "Importer mes pièces" };

/** Adresse publique du point de synchronisation (relais du BFF : l'adresse de l'API n'est jamais montrée). */
async function syncEndpoint(): Promise<string> {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "";
  const protocol = list.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${protocol}://${host}/api/pieces/synchronisation`;
}

async function Import() {
  const context = await getTechnicianContext();
  if (!context) return null; // le layout a déjà redirigé
  const { session, organization } = context;
  if (!sellsSpareParts(organization)) notFound();
  const [integration, endpoint] = await Promise.all([
    fetchSparePartIntegration(session.accessToken, organization.id),
    syncEndpoint(),
  ]);
  if (!integration) return <TeamUnavailable what="L'import de vos pièces" />;
  // Sans réglages enregistrés, on propose le lieu et le contact habituels (dernière pièce, sinon l'adresse du service)
  const defaults = integration.settings ?? {
    ...(await fetchPickup(session, organization)).defaults,
    default_condition: "USED" as const,
  };
  return (
    <ImportView
      organizationId={organization.id}
      integration={integration}
      endpoint={endpoint}
      defaults={defaults}
    />
  );
}

export default function ImportPartsPage() {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Fronton
        back={<BackLink href="/technicien/pieces/gerer">Mes pièces</BackLink>}
        title="Importer mes pièces"
        meta="Depuis un fichier, ou envoyées par votre logiciel de stock."
      />
      <PageBody>
        <Suspense fallback={<FormSkeleton />}>
          <Import />
        </Suspense>
      </PageBody>
    </main>
  );
}
