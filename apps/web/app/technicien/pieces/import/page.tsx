import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import { TeamUnavailable } from "@/components/technician/team-unavailable";
import { fetchOwnSpareParts, fetchSparePartIntegration } from "@/lib/spare-parts/server";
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
  // Sans réglages enregistrés, on propose le lieu et le contact de la dernière pièce saisie
  const last = integration.settings
    ? undefined
    : (await fetchOwnSpareParts(session.accessToken, organization.id, { limit: 1 }))?.items[0];
  return (
    <ImportView
      organizationId={organization.id}
      integration={integration}
      endpoint={endpoint}
      defaults={
        integration.settings ?? {
          address_line1: last?.address_line1 ?? "",
          postal_code: last?.postal_code ?? "",
          city: last?.city ?? "",
          contact_name: last?.contact_name ?? `${session.me.first_name} ${session.me.last_name}`,
          contact_phone: last?.contact_phone ?? "",
          default_condition: "USED",
        }
      }
    />
  );
}

function ImportSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-72 animate-pulse rounded-xl bg-muted" />
      <div className="h-56 animate-pulse rounded-xl bg-muted" />
      <div className="h-48 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

export default function ImportPartsPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <Link
          href="/technicien/pieces/gerer"
          className="inline-block font-medium text-primary underline underline-offset-4"
        >
          Mes pièces
        </Link>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">Importer mes pièces</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">
          Mettez vos pièces en ligne depuis un fichier, ou laissez votre logiciel de stock les envoyer. Une pièce déjà en
          ligne ne reçoit que sa quantité et son prix ; aucune pièce n&apos;est retirée par un import.
        </p>
        <div className="mt-8">
          <Suspense fallback={<ImportSkeleton />}>
            <Import />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
