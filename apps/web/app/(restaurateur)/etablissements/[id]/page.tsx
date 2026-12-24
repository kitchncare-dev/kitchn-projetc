import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BackLink, FormSkeleton, Fronton, FrontonSkeleton, PageBody } from "@/components/ui/fronton";
import { Panel } from "@/components/ui/panel";
import { Status } from "@/components/ui/status";
import { toInput } from "@/lib/customer/establishments";
import { fetchEstablishment, fetchEstablishmentAccess, fetchEstablishmentLibraries } from "@/lib/customer/establishments-server";
import { fetchMembers } from "@/lib/customer/organization-server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { EstablishmentForm } from "../establishment-form";
import { AccessPhotoSection } from "./access-photo-section";
import { AccessSection } from "./access-section";
import { ArchiveEstablishment } from "./archive-establishment";
import { LibrariesSection } from "./libraries-section";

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

  const place = [establishment.address_line1, [establishment.postal_code, establishment.city].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");

  return (
    <>
      <Fronton
        back={<BackLink href="/etablissements">Établissements</BackLink>}
        title={establishment.name}
        status={archived ? <Status tone="off">Archivé</Status> : undefined}
        meta={place || undefined}
      />
      <PageBody
        aside={
          <>
            {canUpdate || establishment.has_access_photo ? (
              <Panel id="access-photo-title" title="Photo pour trouver le lieu">
                <AccessPhotoSection
                  establishmentId={establishment.id}
                  hasPhoto={establishment.has_access_photo === true}
                  canUpdate={canUpdate}
                />
              </Panel>
            ) : null}
            <Panel id="libraries-title" title="Bibliothèques d’équipements">
              <LibrariesSection
                establishmentId={establishment.id}
                libraries={libraries ?? []}
                canManage={organization.permissions.includes("library.manage") && !archived}
              />
            </Panel>
            {access && members && !archived ? (
              <Panel id="access-title" title="Qui y a accès">
                <AccessSection
                  key={access.user_ids.join()}
                  establishmentId={establishment.id}
                  members={members.items}
                  granted={access.user_ids}
                />
              </Panel>
            ) : null}
            {canUpdate ? <ArchiveEstablishment establishmentId={establishment.id} /> : null}
          </>
        }
      >
        <EstablishmentForm key={establishment.id} establishmentId={establishment.id} initial={toInput(establishment)} readOnly={!canUpdate} />
      </PageBody>
    </>
  );
}

export default function EstablishmentPage({ params }: PageProps<"/etablissements/[id]">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <>
            <FrontonSkeleton />
            <PageBody>
              <FormSkeleton />
            </PageBody>
          </>
        }
      >
        <EstablishmentView params={params} />
      </Suspense>
    </main>
  );
}
