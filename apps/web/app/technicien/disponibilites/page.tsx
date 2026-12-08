import type { Metadata } from "next";
import { Suspense } from "react";

import { LockedNotice, ProfileSection, SectionSkeleton } from "@/components/technician/profile-section";
import { getCoverage, getTechnicianContext } from "@/lib/technician/context";

import { AvailabilityForm } from "./availability-form";
import { TimeOffSection } from "./time-off-section";

// T05 : disponibilités (interrupteur général, horaires habituels) et absences.

export const metadata: Metadata = { title: "Horaires et absences" };

async function Availability() {
  const context = await getTechnicianContext();
  if (!context) return null;
  const coverage = await getCoverage(context.session.accessToken);
  if (!coverage) throw new Error("Disponibilités indisponibles");
  const locked = !coverage.allowed_actions.includes("update");
  return (
    <div className="flex flex-col gap-12">
      {locked ? <LockedNotice userId={context.session.me.id} /> : null}
      <AvailabilityForm
        ownerId={context.session.me.id}
        locked={locked}
        initial={{
          is_available: coverage.availability.is_available,
          weekly_hours: coverage.availability.weekly_hours,
        }}
      />
      <TimeOffSection items={coverage.upcoming_time_off} locked={locked} />
    </div>
  );
}

export default function AvailabilityPage() {
  return (
    <ProfileSection
      title="Horaires et absences"
      intro="Les propositions vous arrivent seulement quand vous êtes disponible."
    >
      <Suspense fallback={<SectionSkeleton />}>
        <Availability />
      </Suspense>
    </ProfileSection>
  );
}
