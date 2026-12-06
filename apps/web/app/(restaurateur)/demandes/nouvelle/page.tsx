import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import { apiFetch } from "@/lib/api/server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { NewRequestForm, type EquipmentOption } from "./new-request-form";

// R02 : nouvelle demande (docs/web/pages-restaurateur.md, F13). Le plus de choix possible est prérempli :
// établissement unique, équipement de `?equipement=` ou seul équipement, urgence « Normale », créneau du
// lendemain 9 h pour une demande planifiée. L'API reste juge de tout.

export const metadata: Metadata = { title: "Nouvelle demande" };

type Establishment = { id: string; name: string; archived_at: string | null };
type Equipment = {
  id: string;
  display_name: string;
  thermal_class: "HOT" | "COLD";
  establishment: { id: string; name: string };
  library: { id: string; name: string };
  brand: { name: string } | null;
  custom_brand_name: string | null;
  model: string | null;
  location_in_establishment: string | null;
};
type CatalogType = { id: string; name: string; thermal_class: "HOT" | "COLD" };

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

  if (!permissions.has("request.create")) {
    return (
      <p className="text-muted-foreground">
        Votre rôle ne permet pas d&apos;envoyer une demande d&apos;intervention.
        Demandez-le à un responsable de votre organisation.
      </p>
    );
  }

  const org = encodeURIComponent(organization.id);
  const auth = { accessToken: session.accessToken };
  const [establishmentsResponse, equipmentResponse, typesResponse] =
    await Promise.all([
      apiFetch(`/v1/organizations/${org}/establishments?limit=100`, auth),
      apiFetch(`/v1/organizations/${org}/equipment?limit=100`, auth),
      apiFetch("/v1/catalog/equipment-types?limit=100", auth),
    ]);
  if (!establishmentsResponse.ok || !equipmentResponse.ok)
    throw new Error("Formulaire indisponible");
  const establishments = (
    (await establishmentsResponse.json()) as { items: Establishment[] }
  ).items.filter((item) => !item.archived_at);
  const equipment = ((await equipmentResponse.json()) as { items: Equipment[] })
    .items;
  // Le catalogue ne sert qu'aux suggestions : la page reste utilisable sans lui.
  const catalog = typesResponse.ok
    ? ((await typesResponse.json()) as { items: CatalogType[] }).items
    : [];

  if (establishments.length === 0) {
    return (
      <div className="border-y border-border py-8">
        <h2 className="text-xl font-semibold">Aucun établissement</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">
          Une demande concerne un établissement de votre organisation. Aucun ne
          vous est accessible pour le moment : demandez à un responsable de
          vous y donner accès.
        </p>
        <Link
          href="/accueil"
          className={buttonVariants({ variant: "outline", size: "touch", className: "mt-6" })}
        >
          Retour à l&apos;accueil
        </Link>
      </div>
    );
  }

  const params = await searchParams;
  const asked = equipment.find((item) => item.id === first(params.equipement));
  const options: EquipmentOption[] = equipment.map((item) => ({
    id: item.id,
    name: item.display_name,
    thermalClass: item.thermal_class,
    establishmentId: item.establishment.id,
    detail: [
      item.brand?.name ?? item.custom_brand_name,
      item.model,
      item.location_in_establishment ?? item.library.name,
    ]
      .filter(Boolean)
      .join(" · "),
  }));

  return (
    <NewRequestForm
      establishments={establishments.map(({ id, name }) => ({ id, name }))}
      equipment={options}
      catalog={catalog.map(({ id, name, thermal_class }) => ({
        id,
        name,
        thermalClass: thermal_class,
      }))}
      initialEstablishmentId={asked?.establishment.id ?? establishments[0].id}
      initialEquipmentId={asked?.id ?? null}
      canAddEquipment={permissions.has("equipment.manage")}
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

export default function NewRequestPage({
  searchParams,
}: PageProps<"/demandes/nouvelle">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">
          Nouvelle demande
        </h1>
        <div className="mt-8">
          <Suspense fallback={<FormSkeleton />}>
            <Form searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
