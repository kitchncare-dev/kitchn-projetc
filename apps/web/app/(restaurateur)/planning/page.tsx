import type { Metadata } from "next";
import { Suspense } from "react";

import { ScheduleCalendar } from "@/components/schedule/schedule-calendar";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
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
    return <Notice tone="plain">Votre rôle ne donne pas accès aux demandes.</Notice>;
  const initial = await fetchCustomerSchedule(session.accessToken, organization.id).catch(() => null);
  return (
    <ScheduleCalendar side="customer" ownerId={`${organization.id}/${session.me.id}`} initial={initial} />
  );
}

export default function PlanningPage() {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Fronton
        title="Calendrier"
        meta="Interventions planifiées et réparations aux créneaux choisis."
      />
      <PageBody>
        <Suspense fallback={<div aria-hidden="true" className="h-96 animate-pulse rounded-xl bg-muted" />}>
          <Calendar />
        </Suspense>
      </PageBody>
    </main>
  );
}
