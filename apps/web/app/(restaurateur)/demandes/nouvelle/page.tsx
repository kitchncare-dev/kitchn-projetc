import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import { apiFetch } from "@/lib/api/server";
import { currentEstablishment } from "@/lib/customer/current-establishment";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { NewRequestForm, type DraftPrefill, type EquipmentOption } from "./new-request-form";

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

const EQUIPMENT_PAGE = 100;
/** Au-delà, le formulaire serait trop lourd : la recherche porte sur les 500 équipements les plus demandés. */
const EQUIPMENT_MAX = 500;

/** Équipements de l'organisation, les plus souvent en demande d'abord ; `null` si l'API refuse. */
async function loadEquipment(org: string, accessToken: string): Promise<Equipment[] | null> {
  const load = async (offset: number) => {
    const response = await apiFetch(
      `/v1/organizations/${org}/equipment?sort=MOST_REQUESTED&limit=${EQUIPMENT_PAGE}&offset=${offset}`,
      { accessToken },
    );
    return response.ok ? ((await response.json()) as { items: Equipment[]; total: number }) : null;
  };
  const firstPage = await load(0);
  if (!firstPage) return null;
  const offsets: number[] = [];
  for (let offset = EQUIPMENT_PAGE; offset < Math.min(firstPage.total, EQUIPMENT_MAX); offset += EQUIPMENT_PAGE) offsets.push(offset);
  const others = await Promise.all(offsets.map(load));
  const items = [firstPage, ...others].flatMap((page) => page?.items ?? []);
  // Un ajout entre deux lectures décale les pages : jamais deux fois le même appareil
  return [...new Map(items.map((item) => [item.id, item])).values()];
}

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

type DraftResponse = {
  id: string;
  status: string;
  establishment: { id: string };
  equipment: { id: string };
  urgency: "URGENT" | "NORMAL" | "SCHEDULED";
  scheduled_for: string | null;
  description: string;
  allowed_actions: string[];
  attachments: unknown[];
};

/** « 2026-12-07T08:00:00Z » → « 2026-12-07T09:00 », heure de Paris (champ datetime-local). */
function parisLocal(iso: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("fr-FR", {
      timeZone: "Europe/Paris",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Brouillon à reprendre (`?brouillon=`), s'il est encore modifiable et envoyable ; sinon `null`. */
async function loadDraft(id: string | undefined, accessToken: string): Promise<DraftPrefill | null> {
  if (!id) return null;
  const response = await apiFetch(`/v1/service-requests/${encodeURIComponent(id)}`, { accessToken });
  if (!response.ok) return null;
  const draft = (await response.json()) as DraftResponse;
  if (draft.status !== "DRAFT" || !draft.allowed_actions.includes("submit")) return null;
  return {
    id: draft.id,
    establishmentId: draft.establishment.id,
    equipmentId: draft.equipment.id,
    urgency: draft.urgency,
    scheduledFor: draft.scheduled_for ? parisLocal(draft.scheduled_for) : null,
    description: draft.description,
    attachmentCount: draft.attachments.length,
  };
}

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
  const [establishmentsResponse, equipment, typesResponse] =
    await Promise.all([
      apiFetch(`/v1/organizations/${org}/establishments?limit=100`, auth),
      loadEquipment(org, session.accessToken),
      apiFetch("/v1/catalog/equipment-types?limit=100", auth),
    ]);
  if (!establishmentsResponse.ok || !equipment)
    throw new Error("Formulaire indisponible");
  const establishments = (
    (await establishmentsResponse.json()) as { items: Establishment[] }
  ).items.filter((item) => !item.archived_at);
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
  const draft = await loadDraft(first(params.brouillon), session.accessToken);
  const asked = equipment.find(
    (item) => item.id === (draft?.equipmentId ?? first(params.equipement)),
  );
  // Établissement courant (menu du profil) présélectionné ; la personne peut en choisir un autre
  const { current } = await currentEstablishment(session, organization);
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
      initialEstablishmentId={asked?.establishment.id ?? current?.id ?? establishments[0].id}
      initialEquipmentId={asked?.id ?? null}
      draft={draft}
      ownerId={session.me.id}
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
