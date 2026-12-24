import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import { BackLink, Fronton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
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

export default function TeamPage() {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Fronton
        back={<BackLink href="/technicien/profil">Mon profil</BackLink>}
        title="Mon équipe"
        meta={
          <p className="max-w-prose">
            Chaque technicien reçoit les demandes de sa zone et de ses compétences. Vous les voyez aussi, et pouvez choisir
            qui intervient.
          </p>
        }
      />
      <Suspense
        fallback={
          <PageBody>
            <RowsSkeleton rows={3} />
          </PageBody>
        }
      >
        <Team />
      </Suspense>
    </main>
  );
}
