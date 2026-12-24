import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CircleCheck, Plus } from "lucide-react";

import { SwitchToEstablishment } from "@/components/space/establishment-switch";
import { DismissibleConfirmation } from "@/components/site/dismissible-confirmation";
import { buttonVariants } from "@/components/ui/button-variants";
import { FilterChips } from "@/components/ui/filter-chips";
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
      <p className="text-muted-foreground">
        Votre rôle dans {organization.trade_name ?? organization.legal_name} ne donne pas accès aux
        équipements. Demandez-le à un responsable de votre organisation.
      </p>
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
      <SwitchToEstablishment
        establishment={{ id: asked.establishment_id, name: asked.establishment_name }}
        href={equipmentHref(asked.id, archived)}
      />
    );
  const libraryId = libraries.find((library) => library.id === first(params.bibliotheque))?.id;
  const canManage = organization.permissions.includes("equipment.manage");

  return (
    <div className="flex flex-col gap-6">
      {establishments.length > 1 && current ? (
        <p className="-mt-6 text-muted-foreground">
          <span className="font-medium text-foreground">{current.name}</span>. Pour un autre établissement, changez-en
          depuis votre profil, en haut à gauche.
        </p>
      ) : null}
      {added > 0 ? (
        <DismissibleConfirmation href={withoutParam("/equipements", params, "ajoutes")}>
          <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          <span className="font-medium">
            {added > 1 ? `${added} équipements ajoutés` : "Équipement ajouté"}
          </span>
        </DismissibleConfirmation>
      ) : null}
      {canManage ? (
        <Link
          href={libraryId ? `/equipements/nouveau?bibliotheque=${libraryId}` : "/equipements/nouveau"}
          className={buttonVariants({ size: "touch", className: "w-full sm:w-auto sm:self-start" })}
        >
          <Plus aria-hidden="true" data-icon="inline-start" />
          Ajouter un équipement
        </Link>
      ) : null}

      {libraries.length > 1 ? (
        <FilterChips
          label="Filtrer par bibliothèque"
          items={[{ id: undefined, label: "Toutes" }, ...libraries.map((library) => ({
            id: library.id,
            label: library.name,
          }))].map((item) => ({
            key: item.id ?? "all",
            label: item.label,
            href: equipmentHref(item.id, archived),
            current: item.id === libraryId,
          }))}
        />
      ) : null}

      <EquipmentList
        key={`${current?.id ?? "none"}:${libraryId ?? "all"}:${archived}`}
        organizationId={organization.id}
        ownerId={session.me.id}
        establishmentId={current?.id}
        libraryId={libraryId}
        archived={archived}
        initial={initial}
        canManage={canManage}
      />
    </div>
  );
}

function EquipmentSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-12 w-full animate-pulse rounded-md bg-muted sm:w-56" />
      <div className="h-12 animate-pulse rounded-md bg-muted" />
      <div className="h-16 animate-pulse rounded-md bg-muted" />
      <div className="h-16 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function EquipmentPage({ searchParams }: PageProps<"/equipements">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-4xl">
        <h1 className="text-3xl font-semibold tracking-tight">Équipements</h1>
        <div className="mt-8">
          <Suspense fallback={<EquipmentSkeleton />}>
            <Equipment searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
