import type { Metadata } from "next";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminPage } from "@/components/admin/admin-page";
import { CatalogTabs } from "@/components/admin/catalog-tabs";
import { ListSearch, Pager } from "@/components/admin/list-controls";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterChips } from "@/components/ui/filter-chips";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { ListTools } from "@/components/ui/list-tools";
import { Notice } from "@/components/ui/notice";
import { CATALOG_PAGE_SIZE, fetchAllTypes, fetchBrands } from "@/lib/admin/catalog-server";
import { requirePlatform } from "@/lib/admin/guard";
import { THERMAL_LABEL } from "@/lib/customer/equipment";

import { BrandList, NewBrand } from "./brand-forms";

// A32 : marques (docs/web/pages-admin.md, F08). `?etat=actives|inactives`, `?q=`, `?page=` (50 par page).

export const metadata: Metadata = { title: "Marques" };

const STATES = { actives: "true", inactives: "false" } as const;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function href(filter: { etat: string; q: string }, page = 1) {
  const params = new URLSearchParams();
  if (filter.etat) params.set("etat", filter.etat);
  if (filter.q) params.set("q", filter.q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/admin/catalogue/marques${query ? `?${query}` : ""}`;
}

async function BrandsView({ searchParams }: { searchParams: PageProps<"/admin/catalogue/marques">["searchParams"] }) {
  const session = await requirePlatform("admin:catalog.manage");
  const raw = await searchParams;
  const etat = first(raw.etat) ?? "";
  const filter = { etat: etat in STATES ? etat : "", q: (first(raw.q) ?? "").trim().slice(0, 100) };
  const page = Math.max(1, Number.parseInt(first(raw.page) ?? "1", 10) || 1);
  const [brands, types] = await Promise.all([
    fetchBrands(session.accessToken, { q: filter.q || null, is_active: filter.etat ? STATES[filter.etat as keyof typeof STATES] : null, page }),
    fetchAllTypes(session.accessToken),
  ]);
  if (!brands || !types)
    return (
      <>
        <Fronton back={<AdminBack top />} title="Catalogue" tabs={<CatalogTabs current="marques" />} />
        <PageBody>
          <Notice tone="warning">Catalogue indisponible. Rechargez la page dans un instant.</Notice>
        </PageBody>
      </>
    );
  const options = types
    .map((type) => ({ id: type.id, name: type.is_active ? type.name : `${type.name} (désactivé)`, group: `${THERMAL_LABEL[type.thermal_class]} · ${type.category_name}` }))
    .sort((a, b) => a.group.localeCompare(b.group, "fr") || a.name.localeCompare(b.name, "fr"));

  return (
    <>
      <Fronton back={<AdminBack top />} title="Catalogue" tabs={<CatalogTabs current="marques" />} />
      <PageBody className="gap-6">
        <ListTools
          search={
            <ListSearch
              action="/admin/catalogue/marques"
              label="Rechercher une marque"
              placeholder="Rechercher une marque"
              value={filter.q}
              hidden={{ etat: filter.etat }}
            />
          }
        >
          <FilterChips
            label="Filtrer par état"
            items={[
              { label: "Toutes", value: "" },
              { label: "Actives", value: "actives" },
              { label: "Désactivées", value: "inactives" },
            ].map(({ label, value }) => ({ key: value || "toutes", label, href: href({ ...filter, etat: value }), current: value === filter.etat }))}
          />
        </ListTools>
        <NewBrand />
        {brands.items.length === 0 ? (
          <EmptyState title={filter.q || filter.etat ? "Aucune marque ne correspond" : "Aucune marque"} />
        ) : (
          <BrandList brands={brands.items} types={options} />
        )}
        <Pager page={page} pages={Math.ceil(brands.total / CATALOG_PAGE_SIZE)} href={(target) => href(filter, target)} />
      </PageBody>
    </>
  );
}

export default function BrandsPage({ searchParams }: PageProps<"/admin/catalogue/marques">) {
  return (
    <AdminPage title="Catalogue" permission="admin:catalog.manage" tabs>
      <BrandsView searchParams={searchParams} />
    </AdminPage>
  );
}
