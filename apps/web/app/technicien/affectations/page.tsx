import type { Metadata } from "next";
import { Suspense } from "react";

import { getTechnicianContext } from "@/lib/technician/context";
import { fetchAssignments } from "@/lib/technician/offers-server";

import { MissionsList } from "./missions-list";

// T12 : missions en cours du technicien (affectations actives, F14).

export const metadata: Metadata = { title: "Missions" };

async function Missions() {
  const context = await getTechnicianContext();
  if (!context) return null;
  const initial = await fetchAssignments(context.session.accessToken);
  if (!initial) return null;
  return <MissionsList ownerId={context.session.me.id} initial={initial} />;
}

function MissionsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="h-20 animate-pulse rounded-md bg-muted" />
      <div className="h-20 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function MissionsPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-4xl">
        <h1 className="text-3xl font-semibold tracking-tight">Missions en cours</h1>
        <div className="mt-8 flex flex-col gap-6">
          <Suspense fallback={<MissionsSkeleton />}>
            <Missions />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
