import type { Metadata } from "next";
import { Suspense } from "react";

import { LockedNotice, ProfileSection, SectionSkeleton } from "@/components/technician/profile-section";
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
      intro="Vous recevez les demandes situées dans ce rayon autour de votre adresse de départ."
    >
      <Suspense fallback={<SectionSkeleton />}>
        <Zone />
      </Suspense>
    </ProfileSection>
  );
}
