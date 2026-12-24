import type { Metadata } from "next";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminPage } from "@/components/admin/admin-page";
import { ListSearch, Pager } from "@/components/admin/list-controls";
import { RecordList, RecordRow } from "@/components/admin/record-list";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterChips } from "@/components/ui/filter-chips";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { ListTools } from "@/components/ui/list-tools";
import { Notice } from "@/components/ui/notice";
import { Status } from "@/components/ui/status";
import { TabLinks } from "@/components/ui/tab-links";
import {
  ACCOUNT_STATUSES,
  ORGANIZATION_STATUS_FILTER_LABEL,
  ORGANIZATION_STATUS_LABEL,
  ORGANIZATION_TYPES,
  ORGANIZATION_TYPE_FILTER_LABEL,
  ORGANIZATION_TYPE_LABEL,
} from "@/lib/admin/accounts";
import { PAGE_SIZE, fetchOrganizations } from "@/lib/admin/accounts-server";
import { requirePlatform } from "@/lib/admin/guard";

// A12 : organisations (docs/web/pages-admin.md, F06). `?type=`, `?statut=`, `?q=` (raison sociale, nom
// commercial, ville, début du SIRET) et `?page=`.

export const metadata: Metadata = { title: "Organisations" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const pick = <T extends string>(value: string | undefined, allowed: readonly T[]) =>
  value && (allowed as readonly string[]).includes(value) ? (value as T) : null;

type Filter = { type: string | null; statut: string | null; q: string };

function href(filter: Filter, page = 1) {
  const params = new URLSearchParams();
  if (filter.type) params.set("type", filter.type);
  if (filter.statut) params.set("statut", filter.statut);
  if (filter.q) params.set("q", filter.q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/admin/organisations${query ? `?${query}` : ""}`;
}

async function OrganizationsView({ searchParams }: { searchParams: PageProps<"/admin/organisations">["searchParams"] }) {
  const session = await requirePlatform("admin:organization.read");
  const params = await searchParams;
  const filter: Filter = {
    type: pick(first(params.type), ORGANIZATION_TYPES),
    statut: pick(first(params.statut), ACCOUNT_STATUSES),
    q: (first(params.q) ?? "").trim().slice(0, 100),
  };
  const page = Math.max(1, Number.parseInt(first(params.page) ?? "1", 10) || 1);
  const result = await fetchOrganizations(session.accessToken, {
    type: filter.type,
    status: filter.statut,
    q: filter.q || null,
    page,
  });
  const fronton = (
    <Fronton
      back={<AdminBack />}
      title="Organisations"
      tabs={
        <TabLinks
          label="Organisations par type"
          items={[null, ...ORGANIZATION_TYPES].map((value) => ({
            key: value ?? "toutes",
            label: value ? ORGANIZATION_TYPE_FILTER_LABEL[value] : "Toutes",
            href: href({ ...filter, type: value }),
            current: value === filter.type,
          }))}
        />
      }
    />
  );
  if (!result)
    return (
      <>
        {fronton}
        <PageBody>
          <Notice tone="warning">Liste indisponible. Rechargez la page dans un instant.</Notice>
        </PageBody>
      </>
    );

  return (
    <>
      {fronton}
      <PageBody className="gap-6">
        <ListTools
          search={
            <ListSearch
              action="/admin/organisations"
              placeholder="Raison sociale, nom commercial, ville ou début du SIRET"
              value={filter.q}
              hidden={{ type: filter.type, statut: filter.statut }}
            />
          }
        >
          <FilterChips
            label="Filtrer par statut"
            items={[null, ...ACCOUNT_STATUSES].map((value) => ({
              key: value ?? "tous",
              label: value ? ORGANIZATION_STATUS_FILTER_LABEL[value] : "Tous statuts",
              href: href({ ...filter, statut: value }),
              current: value === filter.statut,
            }))}
          />
        </ListTools>

        {result.items.length === 0 ? (
          <EmptyState title={filter.q || filter.type || filter.statut ? "Aucune organisation ne correspond" : "Aucune organisation"}>
            {filter.q ? "Essayez avec une partie du nom, la ville ou le début du SIRET." : null}
          </EmptyState>
        ) : (
          <RecordList headings={["Organisation", "Statut", "Ville"]}>
            {result.items.map((organization) => (
              <RecordRow
                key={organization.id}
                href={`/admin/organisations/${organization.id}`}
                title={organization.trade_name ?? organization.legal_name}
                meta={
                  <>
                    {ORGANIZATION_TYPE_LABEL[organization.type] ?? organization.type}
                    {organization.siret ? ` · ${organization.siret}` : ""}
                  </>
                }
                status={
                  organization.archived_at ? (
                    <Status tone="off">Archivée</Status>
                  ) : (
                    <Status tone={organization.status === "SUSPENDED" ? "problem" : "done"}>
                      {ORGANIZATION_STATUS_LABEL[organization.status] ?? organization.status}
                    </Status>
                  )
                }
                detail={organization.city}
              />
            ))}
          </RecordList>
        )}

        <Pager page={page} pages={Math.ceil(result.total / PAGE_SIZE)} href={(target) => href(filter, target)} />
      </PageBody>
    </>
  );
}

export default function OrganizationsPage({ searchParams }: PageProps<"/admin/organisations">) {
  return (
    <AdminPage title="Organisations" permission="admin:organization.read" tabs>
      <OrganizationsView searchParams={searchParams} />
    </AdminPage>
  );
}
