import type { Metadata } from "next";
import { Suspense } from "react";

import { FrontonSkeleton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { fetchRequestQuote } from "@/lib/customer/request-detail-server";
import { fetchRequestsPage } from "@/lib/customer/requests-server";
import type { ServiceRequestSummary } from "@/lib/customer/requests";
import { fetchCustomerSchedule } from "@/lib/schedule/server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { HomeBoard, type PendingQuote } from "./home-board";

// Accueil de l'espace restaurateur (docs/web/pages-restaurateur.md, R00) : ce qui attend une décision, les demandes en
// cours, les rendez-vous les plus proches.

export const metadata: Metadata = { title: "Accueil" };

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Europe/Paris",
});

/** Un devis n'existe qu'une fois le technicien affecté ; les plus récentes demandes suffisent à l'accueil. */
const QUOTES_READ = 6;

/** Devis en attente d'un choix. Un complément : sans réponse de l'API, la demande reste dans la liste « En cours ». */
async function pendingQuotes(accessToken: string, requests: ServiceRequestSummary[]): Promise<PendingQuote[]> {
  const candidates = requests
    .filter((request) => request.status === "ASSIGNED" || request.status === "IN_PROGRESS")
    .slice(0, QUOTES_READ);
  const found = await Promise.all(
    candidates.map(async (request): Promise<PendingQuote | null> => {
      const quote = await fetchRequestQuote(accessToken, request.id).catch(() => undefined);
      if (!quote) return null;
      const decide = quote.allowed_actions.includes("accept") || quote.allowed_actions.includes("schedule");
      const slot = quote.allowed_actions.includes("choose_slot") && quote.version.slots.length > 0;
      if (!decide && !slot) return null;
      return {
        requestId: request.id,
        kind: decide ? "decide" : "slot",
        totalCents: quote.version.total_cents,
        currency: quote.version.currency,
        deadline: decide ? quote.decision_deadline : quote.scheduling_deadline,
      };
    }),
  );
  return found.filter((quote) => quote !== null);
}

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
      quotes={requests ? await pendingQuotes(session.accessToken, requests.items) : []}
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
