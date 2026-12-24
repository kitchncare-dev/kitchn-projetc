import type { Metadata } from "next";
import { Suspense } from "react";

import { LockedNotice, ProfileSection } from "@/components/technician/profile-section";
import { FormSkeleton } from "@/components/ui/fronton";
import { getCoverage, getTechnicianContext } from "@/lib/technician/context";

import { ZoneForm } from "./zone-form";

// T04 : zone d'intervention (adresse de départ, rayon, départements entiers).

export const metadata: Metadata = { title: "Zone d'intervention" };

async function Zone() {
  const context = await getTechnicianContext();
  if (!context) return null;
  const coverage = await getCoverage(context.session.accessToken);
  if (!coverage) throw new Error("Zone indisponible");
  const locked = !coverage.allowed_actions.includes("update");
  return (
    <>
      {locked ? <LockedNotice userId={context.session.me.id} /> : null}
      <ZoneForm area={coverage.service_area} locked={locked} />
    </>
  );
}

export default function ZonePage() {
  return (
    <ProfileSection
      title="Zone d'intervention"
      meta="Les demandes vous sont proposées autour de votre adresse de départ."
    >
      <Suspense fallback={<FormSkeleton />}>
        <Zone />
      </Suspense>
    </ProfileSection>
  );
}
