import { CalendarOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ScheduleCalendar } from "@/components/schedule/schedule-calendar";
import { buttonVariants } from "@/components/ui/button-variants";
import { Fronton, PageBody } from "@/components/ui/fronton";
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
    <main id="contenu" className="flex flex-1 flex-col">
      <Fronton
        title="Calendrier"
        meta="Touchez un jour pour voir ses rendez-vous ou bloquer un créneau."
        action={
          <Link href="/technicien/disponibilites" className={buttonVariants({ variant: "outline" })}>
            <CalendarOff aria-hidden="true" />
            Horaires et absences
          </Link>
        }
      />
      <PageBody>
        <Suspense fallback={<div aria-hidden="true" className="h-96 animate-pulse rounded-xl bg-muted" />}>
          <Calendar />
        </Suspense>
      </PageBody>
    </main>
  );
}
