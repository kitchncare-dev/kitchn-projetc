import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { toInput } from "@/lib/customer/establishments";
import { fetchEstablishment, fetchEstablishmentAccess, fetchEstablishmentLibraries } from "@/lib/customer/establishments-server";
import { fetchMembers } from "@/lib/customer/organization-server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { BackLink } from "../back-link";
import { EstablishmentForm } from "../establishment-form";
import { AccessPhotoSection } from "./access-photo-section";
import { AccessSection } from "./access-section";
import { ArchiveEstablishment } from "./archive-establishment";
import { LibrariesSection } from "./libraries-section";
import { Panel } from "@/components/ui/panel";

// R21 : fiche d'un établissement (F04, F08) : informations (modifiables avec `establishment.update`),
// bibliothèques, accès des membres (avec `organization.manage_members`), archivage.

export const metadata: Metadata = { title: "Établissement" };

async function EstablishmentView({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  const { id } = await params;
  const manageAccess = organization.permissions.includes("organization.manage_members");
  const [establishment, libraries, access, members] = await Promise.all([
    fetchEstablishment(session.accessToken, id),
    fetchEstablishmentLibraries(session.accessToken, id),
    manageAccess ? fetchEstablishmentAccess(session.accessToken, id) : Promise.resolve(undefined),
    manageAccess ? fetchMembers(session.accessToken, organization.id) : Promise.resolve(undefined),
  ]);
  if (establishment === null) return null; // session perdue
  if (establishment === undefined) notFound();
  const archived = establishment.archived_at !== null;
  const canUpdate = organization.permissions.includes("establishment.update") && !archived;

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{establishment.name}</h1>
        {archived ? <p className="mt-2 font-medium text-primary">Archivé</p> : null}
      </div>
      <EstablishmentForm key={establishment.id} establishmentId={establishment.id} initial={toInput(establishment)} readOnly={!canUpdate} />
      {canUpdate || establishment.has_access_photo ? (
        <Panel id="access-photo-title" title="Photo pour trouver le lieu">
          <AccessPhotoSection establishmentId={establishment.id} hasPhoto={establishment.has_access_photo === true} canUpdate={canUpdate} />
        </Panel>
      ) : null}
      <Panel id="libraries-title" title="Bibliothèques">
        <LibrariesSection
          establishmentId={establishment.id}
          libraries={libraries ?? []}
          canManage={organization.permissions.includes("library.manage") && !archived}
        />
      </Panel>
      {access && members && !archived ? (
        <Panel id="access-title" title="Accès">
          <AccessSection key={access.user_ids.join()} establishmentId={establishment.id} members={members.items} granted={access.user_ids} />
        </Panel>
      ) : null}
      {canUpdate ? <ArchiveEstablishment establishmentId={establishment.id} /> : null}
    </div>
  );
}

export default function EstablishmentPage({ params }: PageProps<"/etablissements/[id]">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <BackLink href="/etablissements">Établissements</BackLink>
        <div className="mt-4">
          <Suspense
            fallback={
              <div aria-hidden="true" className="flex flex-col gap-6">
                <div className="h-8 w-2/3 animate-pulse rounded-md bg-muted" />
                <div className="h-96 animate-pulse rounded-md bg-muted" />
              </div>
            }
          >
            <EstablishmentView params={params} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
