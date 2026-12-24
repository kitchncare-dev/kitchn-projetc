import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { FrontonSkeleton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { fetchTechnicianSchedule } from "@/lib/schedule/server";
import { getCoverage, getTechnicianContext } from "@/lib/technician/context";
import { fetchAssignments, fetchOffersPage } from "@/lib/technician/offers-server";

import { HomeBoard } from "./home-board";

// Accueil de l'espace technicien (T00) : une fois le dossier accepté, les missions acceptées et les interventions
// planifiées, sans passer par l'onglet Missions ; avant, le profil, où le technicien voit ce qu'il lui reste à faire.

export const metadata: Metadata = { title: "Accueil" };

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Europe/Paris",
});

/** Le planning est un complément : son absence ne doit pas empêcher d'afficher les missions. */
async function schedule(accessToken: string) {
  try {
    return await fetchTechnicianSchedule(accessToken);
  } catch {
    return null;
  }
}

/** Le nombre de propositions est un complément : son absence ne doit pas empêcher d'afficher les missions. */
async function pendingOffers(accessToken: string) {
  try {
    return await fetchOffersPage(accessToken, "PENDING", 1);
  } catch {
    return null;
  }
}

async function Home() {
  const context = await getTechnicianContext();
  if (!context) return null; // le layout a déjà redirigé
  const { session } = context;
  const coverage = await getCoverage(session.accessToken);
  if (!coverage?.readiness.can_operate) redirect("/technicien/profil");

  const [missions, offers, planned] = await Promise.all([
    fetchAssignments(session.accessToken),
    pendingOffers(session.accessToken),
    schedule(session.accessToken),
  ]);
  if (!missions) return null;

  return (
    <HomeBoard
      day={dayFormat.format(new Date())}
      ownerId={session.me.id}
      missions={missions}
      offers={offers}
      schedule={planned}
    />
  );
}

export default function TechnicianHome() {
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
