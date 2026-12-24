import type { Metadata } from "next";
import { Suspense } from "react";

import { FrontonSkeleton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { fetchPendingQuotes } from "@/lib/customer/pending-quotes-server";
import { fetchRequestsPage } from "@/lib/customer/requests-server";
import { fetchCustomerSchedule } from "@/lib/schedule/server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { HomeBoard } from "./home-board";

// Accueil de l'espace restaurateur (docs/web/pages-restaurateur.md, R00) : ce qui attend une décision, les demandes en
// cours, les rendez-vous les plus proches.

export const metadata: Metadata = { title: "Accueil" };

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Europe/Paris",
});

async function Home() {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  const canRead = organization.permissions.includes("request.read");
  // Le planning est un complément : son absence n'empêche pas d'afficher l'accueil
  const [requests, planned] = canRead
    ? await Promise.all([
        fetchRequestsPage(session.accessToken, organization.id, "en-cours", 1),
        fetchCustomerSchedule(session.accessToken, organization.id).catch(() => null),
      ])
    : [null, null];

  return (
    <HomeBoard
      day={dayFormat.format(new Date())}
      organizationId={organization.id}
      ownerId={`${organization.id}/${session.me.id}`}
      canCreate={organization.permissions.includes("request.create")}
      requests={requests}
      quotes={requests ? await fetchPendingQuotes(session.accessToken, requests.items) : []}
      schedule={planned}
    />
  );
}

export default function HomePage() {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <>
            <FrontonSkeleton action />
            <PageBody>
              <RowsSkeleton />
            </PageBody>
          </>
        }
      >
        <Home />
      </Suspense>
    </main>
  );
}
