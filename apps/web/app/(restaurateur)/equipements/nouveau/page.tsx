import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { SwitchToEstablishment } from "@/components/space/establishment-switch";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { BackLink, FormSkeleton, Fronton, PageBody } from "@/components/ui/fronton";
import { apiFetch } from "@/lib/api/server";
import { currentEstablishment } from "@/lib/customer/current-establishment";
import { fetchLibraries } from "@/lib/customer/equipment-server";
import type { ThermalClass } from "@/lib/customer/equipment";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { NewEquipmentForm } from "./new-equipment-form";

// R11 : ajouter un équipement (docs/web/pages-restaurateur.md, F08). Le plus de choix possible est prérempli :
// établissement courant (menu du profil), bibliothèque unique (ou celle de `?bibliotheque=`), quantité 1. L'API reste juge de tout.

export const metadata: Metadata = { title: "Ajouter un équipement" };

type CatalogType = { id: string; name: string; thermal_class: ThermalClass };

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

async function Form({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  const permissions = new Set(organization.permissions);

  if (!permissions.has("equipment.manage")) {
    return (
      <p className="text-muted-foreground">
        Votre rôle ne permet pas d&apos;ajouter un équipement. Demandez-le à un responsable de votre
        organisation.
      </p>
    );
  }

  const auth = { accessToken: session.accessToken };
  const [{ establishments, current }, libraries, typesResponse] = await Promise.all([
    currentEstablishment(session, organization),
    fetchLibraries(session.accessToken, organization.id),
    apiFetch("/v1/catalog/equipment-types?limit=100", auth),
  ]);
  if (!libraries) throw new Error("Formulaire indisponible");
  // Le catalogue ne sert qu'aux suggestions : la page reste utilisable sans lui (« Autre »).
  const catalog = typesResponse.ok ? ((await typesResponse.json()) as { items: CatalogType[] }).items : [];

  if (!current) {
    return (
      <EmptyState
        title="Aucun établissement"
        action={
          <Link href="/equipements" className={buttonVariants({ variant: "outline" })}>
            Retour aux équipements
          </Link>
        }
      >
        Un équipement est rangé dans un établissement de votre organisation. Aucun ne vous est accessible pour le moment :
        demandez à un responsable de vous y donner accès.
      </EmptyState>
    );
  }

  const params = await searchParams;
  const asked = libraries.find((library) => library.id === first(params.bibliotheque));
  if (asked && asked.establishment_id !== current.id)
    return (
      <SwitchToEstablishment
        establishment={{ id: asked.establishment_id, name: asked.establishment_name }}
        href={`/equipements/nouveau?bibliotheque=${encodeURIComponent(asked.id)}`}
      />
    );

  return (
    <NewEquipmentForm
      key={current.id}
      ownerId={session.me.id}
      establishment={{ id: current.id, name: current.name }}
      severalEstablishments={establishments.length > 1}
      libraries={libraries
        .filter((library) => library.establishment_id === current.id)
        .map(({ id, name }) => ({ id, name }))}
      catalog={catalog.map(({ id, name, thermal_class }) => ({ id, name, thermalClass: thermal_class }))}
      initialLibraryId={asked?.id ?? null}
      canCreateLibrary={permissions.has("library.manage")}
    />
  );
}

export default function NewEquipmentPage({ searchParams }: PageProps<"/equipements/nouveau">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Fronton back={<BackLink href="/equipements">Équipements</BackLink>} title="Ajouter un équipement" />
      <PageBody>
        <Suspense fallback={<FormSkeleton />}>
          <Form searchParams={searchParams} />
        </Suspense>
      </PageBody>
    </main>
  );
}
