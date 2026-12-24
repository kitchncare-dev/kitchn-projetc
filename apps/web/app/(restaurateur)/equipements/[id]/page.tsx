import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { Wrench } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { EquipmentDrawing } from "@/components/ui/equipment-icon";
import { BackLink, Fronton, FrontonSkeleton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { Plate } from "@/components/ui/plate";
import { RowList, rowClass } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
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
  ];
  // Les valeurs longues prennent toute la largeur de la plaque
  const items = rows.map(([label, value]) => ({ label, value, wide: typeof value === "string" && value.length > 18 }));
  return (
    <div className="flex flex-col gap-5">
      <Plate items={items} className="max-w-2xl" />
      {equipment.description ? <p className="max-w-prose whitespace-pre-line">{equipment.description}</p> : null}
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
      <RowList>
        {events.items.map((event) => (
          <li key={event.id} className={`${rowClass} justify-between`}>
            <span>{EVENT_LABEL[event.event_type] ?? event.event_type}</span>
            <span className="shrink-0 text-sm text-muted-foreground">{dateTimeFormat.format(new Date(event.occurred_at))}</span>
          </li>
        ))}
      </RowList>
    );
  }
  const labels = await attributeLabels(token, equipment.equipment_type?.id);
  return (
    <div className="flex flex-col gap-6">
      <Facts equipment={equipment} labels={labels} />
      {can("update") ? (
        <EditEquipment
          equipmentId={equipment.id}
          version={equipment.version}
          initial={{
            name: equipment.name ?? "",
            model: equipment.model ?? "",
            serial_number: equipment.serial_number ?? "",
            location_in_establishment: equipment.location_in_establishment ?? "",
            description: equipment.description ?? "",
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

  const href = (value: EquipmentTab) => (value === "infos" ? `/equipements/${equipment.id}` : `/equipements/${equipment.id}?onglet=${value}`);

  return (
    <>
      <Fronton
        back={<BackLink href="/equipements">Équipements</BackLink>}
        title={equipment.display_name}
        meta={
          <p>
            {equipment.establishment.name} · {equipment.library.name} · {THERMAL_LABEL[equipment.thermal_class]}
          </p>
        }
        lead={
          <EquipmentDrawing
            name={`${equipment.equipment_type?.name ?? equipment.custom_type_name ?? ""} ${equipment.display_name}`}
            className="mt-0.5 size-14 text-muted-foreground sm:size-16"
          />
        }
        status={archived ? <Status tone="off">Archivé</Status> : undefined}
        action={
          !archived && organization.permissions.includes("request.create") ? (
            <Link
              href={`/demandes/nouvelle?equipement=${encodeURIComponent(equipment.id)}`}
              className={buttonVariants({ size: "touch" })}
            >
              <Wrench aria-hidden="true" />
              Demander une intervention
            </Link>
          ) : undefined
        }
        tabs={
          <TabLinks
            label="Sections de la fiche"
            keepScroll
            items={EQUIPMENT_TABS.map((item) => ({
              key: item.value,
              label: item.label,
              href: href(item.value),
              current: item.value === tab,
            }))}
          />
        }
      />
      <PageBody>
        <Suspense key={tab} fallback={<RowsSkeleton rows={3} />}>
          <TabContent tab={tab} equipment={equipment} token={token} canManage={canManage} />
        </Suspense>
        {tab === "infos" ? (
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
        ) : null}
      </PageBody>
    </>
  );
}

export default function EquipmentPage({ params, searchParams }: PageProps<"/equipements/[id]">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <>
            <FrontonSkeleton action />
            <PageBody>
              <RowsSkeleton />
            </PageBody>
          </>
        }
      >
        <EquipmentView params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
