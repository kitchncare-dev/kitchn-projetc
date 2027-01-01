import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ChevronLeft, Wrench } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { cardClass } from "@/components/ui/card-list";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { StatusPill } from "@/components/ui/status-pill";
import { TabLinks } from "@/components/ui/tab-links";
import { apiFetch } from "@/lib/api/server";
import { THERMAL_LABEL } from "@/lib/customer/equipment";
import {
  EQUIPMENT_TABS,
  EVENT_LABEL,
  parseTab,
  type EquipmentDetail,
  type EquipmentTab,
} from "@/lib/customer/equipment-detail";
import {
  fetchDocuments,
  fetchEquipment,
  fetchEvents,
  fetchHistory,
} from "@/lib/customer/equipment-detail-server";
import { fetchLibraries } from "@/lib/customer/equipment-server";
import { dateTimeFormat } from "@/lib/quote";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";
import { cn } from "@/lib/utils";

import { DocumentsSection } from "./documents-section";
import { EditEquipment } from "./edit-form";
import { EquipmentActions } from "./equipment-actions";
import { HistorySection } from "./history-section";

// R12 : fiche d'un équipement (docs/web/pages-restaurateur.md, F08, F09), ouverte depuis R10. Onglets par adresse
// (`?onglet=`) : chaque onglet ne lit que ses données. Les actions viennent de `allowed_actions` et des droits.

export const metadata: Metadata = { title: "Équipement" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Libellés des caractéristiques du type (catalogue) ; à défaut, le code. */
async function attributeLabels(accessToken: string, typeId: string | undefined): Promise<Map<string, string>> {
  if (!typeId) return new Map();
  try {
    const response = await apiFetch(`/v1/catalog/equipment-types/${encodeURIComponent(typeId)}`, { accessToken });
    if (!response.ok) return new Map();
    const body = (await response.json()) as { attributes?: { code: string; label: string; unit: string | null }[] };
    return new Map((body.attributes ?? []).map((item) => [item.code, item.unit ? `${item.label} (${item.unit})` : item.label]));
  } catch {
    return new Map();
  }
}

function attributeValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "Oui" : "Non";
  return String(value).replace(".", ",");
}

function Facts({ equipment, labels }: { equipment: EquipmentDetail; labels: Map<string, string> }) {
  const warranty =
    equipment.warranty_status === "YES"
      ? equipment.warranty_end_date
        ? `Jusqu'au ${dateFormat.format(new Date(equipment.warranty_end_date))}`
        : "Oui"
      : equipment.warranty_status === "NO"
        ? "Non"
        : null;
  const rows: [string, ReactNode][] = [
    ["Type", equipment.equipment_type?.name ?? equipment.custom_type_name],
    ["Marque", equipment.brand?.name ?? equipment.custom_brand_name],
    ["Modèle", equipment.model],
    ["N° de série", equipment.serial_number],
    ["Emplacement", equipment.location_in_establishment],
    ["Achat", equipment.purchase_date ? dateFormat.format(new Date(equipment.purchase_date)) : null],
    ["Garantie", warranty],
    ["Puissance", equipment.power_kw !== null ? `${String(equipment.power_kw).replace(".", ",")} kW` : null],
    ...Object.entries(equipment.attributes).map(([code, value]): [string, ReactNode] => [labels.get(code) ?? code, attributeValue(value)]),
    ...(equipment.plate_details ?? []).map(({ label, value }): [string, ReactNode] => [label, value]),
  ];
  const shown = rows.filter(([, value]) => value !== null && value !== undefined && value !== "");
  return (
    <div className="flex flex-col gap-4">
      <dl className={cn(cardClass, "divide-y divide-border py-1 sm:py-1")}>
        {shown.map(([label, value], index) => (
          <div key={index} className="flex justify-between gap-4 py-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {equipment.description ? <p className="whitespace-pre-line">{equipment.description}</p> : null}
    </div>
  );
}

async function TabContent({ tab, equipment, token, canManage }: { tab: EquipmentTab; equipment: EquipmentDetail; token: string; canManage: boolean }) {
  const can = (action: string) => equipment.allowed_actions.includes(action);
  if (tab === "documents") {
    const documents = await fetchDocuments(token, equipment.id);
    if (!documents) return null;
    return <DocumentsSection equipmentId={equipment.id} documents={documents} canAdd={can("add_document")} canRemove={canManage && !equipment.archived_at} />;
  }
  if (tab === "historique") {
    const history = await fetchHistory(token, equipment.id);
    if (!history) return null;
    return <HistorySection equipmentId={equipment.id} entries={history.items} canDeclare={canManage && !equipment.archived_at} />;
  }
  if (tab === "journal") {
    const events = await fetchEvents(token, equipment.id);
    if (!events) return null;
    return events.items.length === 0 ? (
      <p className="text-muted-foreground">Aucun événement.</p>
    ) : (
      <ol className={cn(cardClass, "divide-y divide-border py-1 sm:py-1")}>
        {events.items.map((event) => (
          <li key={event.id} className="flex justify-between gap-4 py-3">
            <span>{EVENT_LABEL[event.event_type] ?? event.event_type}</span>
            <span className="text-sm text-muted-foreground">{dateTimeFormat.format(new Date(event.occurred_at))}</span>
          </li>
        ))}
      </ol>
    );
  }
  const labels = await attributeLabels(token, equipment.equipment_type?.id);
  return (
    <div className="flex flex-col gap-4">
      <Facts equipment={equipment} labels={labels} />
      {can("update") ? (
        <EditEquipment
          equipmentId={equipment.id}
          version={equipment.version}
          initial={{
            name: equipment.name ?? "",
            brand: equipment.brand?.name ?? equipment.custom_brand_name ?? "",
            brand_id: equipment.brand?.id ?? null,
            power_kw: equipment.power_kw === null ? "" : String(equipment.power_kw).replace(".", ","),
            model: equipment.model ?? "",
            serial_number: equipment.serial_number ?? "",
            location_in_establishment: equipment.location_in_establishment ?? "",
            description: equipment.description ?? "",
            plate_details: equipment.plate_details ?? [],
          }}
        />
      ) : null}
    </div>
  );
}

async function EquipmentView({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  if (!organization.permissions.includes("equipment.read")) notFound();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const tab = parseTab(first(query.onglet));
  const token = session.accessToken;
  const [equipment, libraries] = await Promise.all([fetchEquipment(token, id), fetchLibraries(token, organization.id)]);
  if (equipment === null) return null; // session perdue : proxy.ts redirige à la prochaine navigation
  if (equipment === undefined) notFound();

  const can = (action: string) => equipment.allowed_actions.includes(action);
  const canManage = organization.permissions.includes("equipment.manage");
  const severalEstablishments = new Set((libraries ?? []).map((library) => library.establishment_id)).size > 1;
  const archived = equipment.archived_at !== null;

  return (
    <div className="flex flex-col">
      <div className="mb-8 flex flex-col gap-4">
        <div>
          <div className="flex items-center gap-3">
            <EquipmentIcon name={equipment.equipment_type?.name ?? equipment.display_name} />
            <h1 className="text-3xl font-bold tracking-tight text-balance">{equipment.display_name}</h1>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {equipment.establishment.name} · {equipment.library.name} · {THERMAL_LABEL[equipment.thermal_class]}
          </p>
          {archived ? <StatusPill className="mt-3">Archivé</StatusPill> : null}
        </div>
        {!archived && organization.permissions.includes("request.create") ? (
          <Link
            href={`/demandes/nouvelle?equipement=${encodeURIComponent(equipment.id)}`}
            className={buttonVariants({ size: "touch", className: "w-full sm:w-auto sm:self-start" })}
          >
            <Wrench aria-hidden="true" data-icon="inline-start" />
            Demander une intervention
          </Link>
        ) : null}
        <EquipmentActions
          ownerId={session.me.id}
          equipmentId={equipment.id}
          name={equipment.display_name}
          version={equipment.version}
          libraryId={equipment.library.id}
          libraries={(libraries ?? []).map((library) => ({
            id: library.id,
            label: severalEstablishments ? `${library.establishment_name} · ${library.name}` : library.name,
          }))}
          canMove={can("move")}
          canArchive={can("archive")}
          canRestore={can("restore")}
        />
      </div>

      <div className="mb-6">
        <TabLinks
          label="Sections de la fiche"
          keepScroll
          items={EQUIPMENT_TABS.map((item) => ({
            key: item.value,
            label: item.label,
            href: item.value === "infos" ? `/equipements/${equipment.id}` : `/equipements/${equipment.id}?onglet=${item.value}`,
            current: item.value === tab,
          }))}
        />
      </div>

      <Suspense key={tab} fallback={<div aria-hidden="true" className="h-40 animate-pulse rounded-md bg-muted" />}>
        <TabContent tab={tab} equipment={equipment} token={token} canManage={canManage} />
      </Suspense>
    </div>
  );
}

function EquipmentSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-8 w-2/3 animate-pulse rounded-md bg-muted" />
      <div className="h-12 animate-pulse rounded-md bg-muted" />
      <div className="h-40 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function EquipmentPage({ params, searchParams }: PageProps<"/equipements/[id]">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <Link
          href="/equipements"
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Équipements
        </Link>
        <div className="mt-4">
          <Suspense fallback={<EquipmentSkeleton />}>
            <EquipmentView params={params} searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
