import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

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
    <>
      <header>
        <p className="text-sm font-medium text-muted-foreground first-letter:uppercase">{dayFormat.format(new Date())}</p>
      </header>
      {/* Le titre (h1) est dans HomeBoard : il résume les missions et propositions du cache de l'appareil. */}
      <HomeBoard ownerId={session.me.id} missions={missions} offers={offers} schedule={planned} />
      <p className="mt-8">
        <Link href="/technicien/pieces" className="font-medium text-primary underline underline-offset-4">
          Chercher une pièce détachée
        </Link>
      </p>
    </>
  );
}

function HomeSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="h-4 w-32 animate-pulse rounded-md bg-muted" />
      <div className="h-9 w-2/3 animate-pulse rounded-md bg-muted" />
      <div className="mt-8 h-6 w-48 animate-pulse rounded-md bg-muted" />
      <div className="h-20 animate-pulse rounded-md bg-muted" />
      <div className="h-20 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function TechnicianHome() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-4xl">
        <Suspense fallback={<HomeSkeleton />}>
          <Home />
        </Suspense>
      </div>
    </main>
  );
}
