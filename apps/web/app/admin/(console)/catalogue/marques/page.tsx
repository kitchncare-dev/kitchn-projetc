import type { Metadata } from "next";
import { Suspense } from "react";

import { CatalogTabs } from "@/components/admin/catalog-tabs";
import { FilterLinks, Pager } from "@/components/admin/list-controls";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { CATALOG_PAGE_SIZE, fetchAllTypes, fetchBrands } from "@/lib/admin/catalog-server";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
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
  if (!brands || !types) return <p className="text-muted-foreground">Marques indisponibles. Rechargez la page dans un instant.</p>;
  const options = types
    .map((type) => ({ id: type.id, name: type.is_active ? type.name : `${type.name} (désactivé)`, group: `${THERMAL_LABEL[type.thermal_class]} · ${type.category_name}` }))
    .sort((a, b) => a.group.localeCompare(b.group, "fr") || a.name.localeCompare(b.name, "fr"));

  return (
    <div className="flex flex-col gap-6">
      <NewBrand />
      <FilterLinks
        label="Filtrer par état"
        options={[
          { label: "Toutes", value: "" },
          { label: "Actives", value: "actives" },
          { label: "Désactivées", value: "inactives" },
        ].map((option) => ({ label: option.label, href: href({ ...filter, etat: option.value }), current: option.value === filter.etat }))}
      />
      <form action="/admin/catalogue/marques" className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {filter.etat ? <input type="hidden" name="etat" value={filter.etat} /> : null}
        <div className="flex-1">
          <SearchField label="Rechercher une marque" name="q" defaultValue={filter.q} maxLength={100} placeholder="Rechercher une marque" />
        </div>
        <Button type="submit" variant="outline" size="touch">
          Rechercher
        </Button>
      </form>
      {brands.items.length === 0 ? (
        <p className="text-muted-foreground">{filter.q || filter.etat ? "Aucune marque ne correspond." : "Aucune marque."}</p>
      ) : (
        <BrandList brands={brands.items} types={options} />
      )}
      <Pager page={page} pages={Math.max(1, Math.ceil(brands.total / CATALOG_PAGE_SIZE))} href={(target) => href(filter, target)} />
    </div>
  );
}

export default function BrandsPage({ searchParams }: PageProps<"/admin/catalogue/marques">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-3xl">
        <Suspense fallback={<div aria-hidden="true" className="h-9 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:catalog.manage">
            <h1 className="text-3xl font-semibold tracking-tight">Catalogue</h1>
            <div className="mt-6">
              <CatalogTabs current="marques" />
            </div>
            <div className="mt-6">
              <Suspense fallback={<div aria-hidden="true" className="h-96 animate-pulse rounded-md bg-muted" />}>
                <BrandsView searchParams={searchParams} />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
