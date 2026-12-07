import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import { apiFetch } from "@/lib/api/server";
import { fetchLibraries } from "@/lib/customer/equipment-server";
import type { ThermalClass } from "@/lib/customer/equipment";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { NewEquipmentForm } from "./new-equipment-form";

// R11 : ajouter un équipement (docs/web/pages-restaurateur.md, F08). Le plus de choix possible est prérempli :
// établissement et bibliothèque uniques (ou celle de `?bibliotheque=`), quantité 1. L'API reste juge de tout.

export const metadata: Metadata = { title: "Ajouter un équipement" };

type Establishment = { id: string; name: string; archived_at: string | null };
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
  const [establishmentsResponse, libraries, typesResponse] = await Promise.all([
    apiFetch(`/v1/organizations/${encodeURIComponent(organization.id)}/establishments?limit=100`, auth),
    fetchLibraries(session.accessToken, organization.id),
    apiFetch("/v1/catalog/equipment-types?limit=100", auth),
  ]);
  if (!establishmentsResponse.ok || !libraries) throw new Error("Formulaire indisponible");
  const establishments = ((await establishmentsResponse.json()) as { items: Establishment[] }).items.filter(
    (item) => !item.archived_at,
  );
  // Le catalogue ne sert qu'aux suggestions : la page reste utilisable sans lui (« Autre »).
  const catalog = typesResponse.ok ? ((await typesResponse.json()) as { items: CatalogType[] }).items : [];

  if (establishments.length === 0) {
    return (
      <div className="border-y border-border py-8">
        <h2 className="text-xl font-semibold">Aucun établissement</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">
          Un équipement est rangé dans un établissement de votre organisation. Aucun ne vous est
          accessible pour le moment : demandez à un responsable de vous y donner accès.
        </p>
        <Link
          href="/equipements"
          className={buttonVariants({ variant: "outline", size: "touch", className: "mt-6" })}
        >
          Retour aux équipements
        </Link>
      </div>
    );
  }

  const params = await searchParams;
  const asked = libraries.find((library) => library.id === first(params.bibliotheque));
  const initialEstablishmentId =
    asked?.establishment_id ??
    establishments.find((item) => libraries.some((library) => library.establishment_id === item.id))?.id ??
    establishments[0].id;

  return (
    <NewEquipmentForm
      ownerId={session.me.id}
      establishments={establishments.map(({ id, name }) => ({ id, name }))}
      libraries={libraries.map(({ id, name, establishment_id }) => ({
        id,
        name,
        establishmentId: establishment_id,
      }))}
      catalog={catalog.map(({ id, name, thermal_class }) => ({ id, name, thermalClass: thermal_class }))}
      initialEstablishmentId={initialEstablishmentId}
      initialLibraryId={asked?.id ?? null}
      canCreateLibrary={permissions.has("library.manage")}
    />
  );
}

function FormSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-24 animate-pulse rounded-md bg-muted" />
      <div className="h-32 animate-pulse rounded-md bg-muted" />
      <div className="h-24 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function NewEquipmentPage({ searchParams }: PageProps<"/equipements/nouveau">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Ajouter un équipement</h1>
        <div className="mt-8">
          <Suspense fallback={<FormSkeleton />}>
            <Form searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
