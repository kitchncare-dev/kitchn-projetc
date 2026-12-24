import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ScheduleCalendar } from "@/components/schedule/schedule-calendar";
import { fetchTechnicianSchedule } from "@/lib/schedule/server";
import { getTechnicianContext } from "@/lib/technician/context";

// Calendrier du technicien (T14, F21) : interventions planifiées, réparations aux créneaux choisis, créneaux bloqués.

export const metadata: Metadata = { title: "Calendrier" };

async function Calendar() {
  const context = await getTechnicianContext();
  if (!context) return null; // le layout a déjà redirigé
  const { session } = context;
  const initial = await fetchTechnicianSchedule(session.accessToken).catch(() => null);
  return <ScheduleCalendar side="technician" ownerId={session.me.id} initial={initial} />;
}

export default function TechnicianPlanningPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
        <header>
          <h1 className="text-3xl font-bold tracking-tight">Calendrier</h1>
          <p className="mt-2 max-w-prose text-muted-foreground">
            Vos rendez-vous et vos créneaux bloqués. Touchez un jour pour en bloquer un, ou réglez vos{" "}
            <Link href="/technicien/disponibilites" className="font-medium text-primary underline-offset-4 hover:underline dark:underline">
              horaires et absences
            </Link>
            .
          </p>
        </header>
        <Suspense fallback={<div aria-hidden="true" className="h-80 animate-pulse rounded-xl bg-muted" />}>
          <Calendar />
        </Suspense>
      </div>
    </main>
  );
}
