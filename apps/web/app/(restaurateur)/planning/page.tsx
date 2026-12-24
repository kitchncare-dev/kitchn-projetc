import type { Metadata } from "next";
import { Suspense } from "react";

import { ScheduleCalendar } from "@/components/schedule/schedule-calendar";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";
import { fetchCustomerSchedule } from "@/lib/schedule/server";

// Calendrier du restaurateur (R04 bis, F18, F21) : tout ce qui est planifié dans les établissements accessibles.

export const metadata: Metadata = { title: "Calendrier" };

async function Calendar() {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  if (!organization.permissions.includes("request.read"))
    return <p className="text-muted-foreground">Votre rôle ne donne pas accès aux demandes.</p>;
  const initial = await fetchCustomerSchedule(session.accessToken, organization.id).catch(() => null);
  return (
    <ScheduleCalendar side="customer" ownerId={`${organization.id}/${session.me.id}`} initial={initial} />
  );
}

export default function PlanningPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
        <header>
          <h1 className="text-3xl font-bold tracking-tight">Calendrier</h1>
          <p className="mt-2 max-w-prose text-muted-foreground">
            Interventions planifiées et réparations aux créneaux choisis.
          </p>
        </header>
        <Suspense fallback={<div aria-hidden="true" className="h-80 animate-pulse rounded-xl bg-muted" />}>
          <Calendar />
        </Suspense>
      </div>
    </main>
  );
}
