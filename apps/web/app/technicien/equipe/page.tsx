import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import { apiFetch } from "@/lib/api/server";
import { getTechnicianContext } from "@/lib/technician/context";
import { managesTeam, type TeamTechnician } from "@/lib/technician/team";

import { TeamView } from "./team-view";

// Équipe (R14) : société de réparation ou service technique d'un CHR. Le propriétaire ajoute ses techniciens (un
// compte chacun, mot de passe provisoire montré une fois), en renouvelle le mot de passe tant qu'il n'a pas servi
// et retire ceux qui partent. Les demandes et missions de l'équipe sont dans « Propositions » et « Missions ».

export const metadata: Metadata = { title: "Mon équipe" };

async function Team() {
  const context = await getTechnicianContext();
  if (!context) return null; // le layout a déjà redirigé
  const { session, organization } = context;
  if (!managesTeam(organization)) notFound();
  const response = await apiFetch(`/v1/organizations/${organization.id}/technicians`, {
    accessToken: session.accessToken,
  });
  if (!response.ok) throw new Error("Équipe indisponible");
  const { items } = (await response.json()) as { items: TeamTechnician[] };
  return <TeamView organizationId={organization.id} technicians={items} />;
}

function TeamSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-48 animate-pulse rounded-xl bg-muted" />
      <div className="h-64 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

export default function TeamPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Mon équipe</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">
          Chaque technicien a son compte. Il reçoit les demandes de sa zone et de ses compétences ; vous les voyez
          aussi et pouvez choisir qui intervient.
        </p>
        <div className="mt-8">
          <Suspense fallback={<TeamSkeleton />}>
            <Team />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
