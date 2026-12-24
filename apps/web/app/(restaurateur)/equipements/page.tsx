import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CircleCheck, Plus } from "lucide-react";

import { SwitchToEstablishment } from "@/components/space/establishment-switch";
import { DismissibleConfirmation } from "@/components/site/dismissible-confirmation";
import { buttonVariants } from "@/components/ui/button-variants";
import { Fronton, PageBody, PageSkeleton } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { withoutParam } from "@/lib/url-params";
import { currentEstablishment } from "@/lib/customer/current-establishment";
import { equipmentHref } from "@/lib/customer/equipment";
import { fetchEquipmentPage, fetchLibraries, safeId } from "@/lib/customer/equipment-server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { EquipmentList } from "./equipment-list";

// R10 : mes équipements (docs/web/pages-restaurateur.md, F08). Premier affichage rendu ici, puis la liste vit
// dans le cache client (ADR 0013) : lisible hors ligne. Archiver retire l'équipement de la liste tout de suite
// (« Annuler » pendant quelques secondes) ; les archivés restent consultables et se restaurent.
// Un seul établissement à la fois : celui choisi dans le menu du profil (demande du propriétaire, 2026-12-23).
// Une ligne ouvre la fiche de l'équipement (R12).

export const metadata: Metadata = { title: "Équipements" };

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

async function Equipment({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé

  if (!organization.permissions.includes("equipment.read")) {
    return (
      <>
        <Fronton title="Équipements" />
        <PageBody>
          <Notice tone="plain">
            Votre rôle dans {organization.trade_name ?? organization.legal_name} ne donne pas accès aux équipements.
            Demandez-le à un responsable de votre organisation.
          </Notice>
        </PageBody>
      </>
    );
  }

  const params = await searchParams;
  const archived = first(params.archives) === "1";
  const added = Number(first(params.ajoutes)) || 0;
  const { establishments, current } = await currentEstablishment(session, organization);
  const [allLibraries, initial] = await Promise.all([
    fetchLibraries(session.accessToken, organization.id),
    fetchEquipmentPage(session.accessToken, organization.id, {
      establishmentId: current?.id,
      libraryId: safeId(first(params.bibliotheque)),
      archived,
      q: "",
      page: 1,
    }),
  ]);
  if (!allLibraries || !initial) return null; // session perdue : proxy.ts redirige à la prochaine navigation
  const asked = allLibraries.find((library) => library.id === first(params.bibliotheque));
  const libraries = allLibraries.filter((library) => !current || library.establishment_id === current.id);
  // Lien vers une bibliothèque d'un autre établissement : on propose de s'y placer
  if (asked && current && asked.establishment_id !== current.id)
    return (
      <>
        <Fronton title="Équipements" />
        <PageBody>
          <SwitchToEstablishment
            establishment={{ id: asked.establishment_id, name: asked.establishment_name }}
            href={equipmentHref(asked.id, archived)}
          />
        </PageBody>
      </>
    );
  const libraryId = libraries.find((library) => library.id === first(params.bibliotheque))?.id;
  const canManage = organization.permissions.includes("equipment.manage");

  return (
    <>
      <Fronton
        title={archived ? "Équipements archivés" : "Équipements"}
        // Un seul établissement à la fois : son nom est déjà dans la barre du haut, on dit seulement où en changer.
        meta={establishments.length > 1 && current ? `${current.name}. Changez d’établissement en haut de l’écran.` : undefined}
        action={
          canManage ? (
            <Link
              href={libraryId ? `/equipements/nouveau?bibliotheque=${libraryId}` : "/equipements/nouveau"}
              className={buttonVariants({ size: "touch" })}
            >
              <Plus aria-hidden="true" />
              Ajouter un équipement
            </Link>
          ) : undefined
        }
      />
      <PageBody className="gap-5">
        {added > 0 ? (
          <DismissibleConfirmation href={withoutParam("/equipements", params, "ajoutes")}>
            <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
            <span className="font-semibold">{added > 1 ? `${added} équipements ajoutés` : "Équipement ajouté"}</span>
          </DismissibleConfirmation>
        ) : null}
        <EquipmentList
          key={`${current?.id ?? "none"}:${libraryId ?? "all"}:${archived}`}
          organizationId={organization.id}
          ownerId={session.me.id}
          establishmentId={current?.id}
          libraryId={libraryId}
          libraries={libraries.map(({ id, name }) => ({ id, name }))}
          archived={archived}
          initial={initial}
          canManage={canManage}
        />
      </PageBody>
    </>
  );
}

export default function EquipmentPage({ searchParams }: PageProps<"/equipements">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense fallback={<PageSkeleton title="Équipements" action />}>
        <Equipment searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
