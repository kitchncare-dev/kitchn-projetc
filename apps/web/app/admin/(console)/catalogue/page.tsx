import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { Section } from "@/components/admin/detail";
import { FilterLinks, Pager } from "@/components/admin/list-controls";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { categoryTree } from "@/lib/admin/catalog";
import { CATALOG_PAGE_SIZE, fetchCategories, fetchTypes } from "@/lib/admin/catalog-server";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
import { THERMAL_LABEL } from "@/lib/customer/equipment";

import { CategoryRow, NewType } from "./catalog-forms";

// A30 : catalogue (docs/web/pages-admin.md, F07). Arbre des catégories (Chaud, Froid et sous-catégories) et
// types de produits : `?categorie=` (identifiant), `?etat=actifs|inactifs`, `?q=`, `?page=`. Une ligne de type
// mène à A31 ; liens vers les marques (A32) et les caractéristiques (A33).

export const metadata: Metadata = { title: "Catalogue" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATES = { actifs: "true", inactifs: "false" } as const;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

type Filter = { categorie: string; etat: string; q: string };

function href(filter: Filter, page = 1) {
  const params = new URLSearchParams();
  if (filter.categorie) params.set("categorie", filter.categorie);
  if (filter.etat) params.set("etat", filter.etat);
  if (filter.q) params.set("q", filter.q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/admin/catalogue${query ? `?${query}` : ""}`;
}

async function CatalogView({ searchParams }: { searchParams: PageProps<"/admin/catalogue">["searchParams"] }) {
  const session = await requirePlatform("admin:catalog.manage");
  const raw = await searchParams;
  const categorie = first(raw.categorie) ?? "";
  const etat = first(raw.etat) ?? "";
  const filter: Filter = {
    categorie: UUID.test(categorie) ? categorie : "",
    etat: etat in STATES ? etat : "",
    q: (first(raw.q) ?? "").trim().slice(0, 100),
  };
  const page = Math.max(1, Number.parseInt(first(raw.page) ?? "1", 10) || 1);
  const [categories, types] = await Promise.all([
    fetchCategories(session.accessToken),
    fetchTypes(session.accessToken, {
      category_id: filter.categorie || null,
      q: filter.q || null,
      is_active: filter.etat ? STATES[filter.etat as keyof typeof STATES] : null,
      page,
    }),
  ]);
  if (!categories || !types) return <p className="text-muted-foreground">Catalogue indisponible. Rechargez la page dans un instant.</p>;
  const tree = categoryTree(categories);
  const options = tree.map((category) => ({
    value: category.id,
    label: `${"— ".repeat(category.depth)}${category.name}${category.is_active ? "" : " (désactivée)"}`,
  }));
  const selected = tree.find((category) => category.id === filter.categorie);

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <nav aria-label="Autres pages du catalogue" className="flex flex-wrap gap-x-6">
        <Link href="/admin/catalogue/marques" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
          Marques
        </Link>
        <Link href="/admin/catalogue/caracteristiques" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
          Caractéristiques
        </Link>
      </nav>

      <Section id="types-title" title="Types de produits">
        <FilterLinks
          label="Filtrer par état"
          options={[
            { label: "Tous", value: "" },
            { label: "Actifs", value: "actifs" },
            { label: "Désactivés", value: "inactifs" },
          ].map((option) => ({ label: option.label, href: href({ ...filter, etat: option.value }), current: option.value === filter.etat }))}
        />
        <form action="/admin/catalogue" className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {filter.categorie ? <input type="hidden" name="categorie" value={filter.categorie} /> : null}
          {filter.etat ? <input type="hidden" name="etat" value={filter.etat} /> : null}
          <div className="flex-1">
            <SearchField label="Rechercher un type" name="q" defaultValue={filter.q} maxLength={100} placeholder="Rechercher un type" />
          </div>
          <Button type="submit" variant="outline" size="touch">
            Rechercher
          </Button>
        </form>
        {selected ? (
          <p className="text-sm">
            Catégorie : <span className="font-medium">{selected.name}</span> ·{" "}
            <Link href={href({ ...filter, categorie: "" })} className="underline underline-offset-4">
              toutes les catégories
            </Link>
          </p>
        ) : null}
        {types.items.length === 0 ? (
          <p className="text-muted-foreground">{filter.q || filter.etat || filter.categorie ? "Aucun type ne correspond." : "Aucun type de produit."}</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {types.items.map((type) => (
              <li key={type.id}>
                <Link
                  href={`/admin/catalogue/types/${type.id}`}
                  className="flex flex-col gap-1 py-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-2"
                >
                  <span className={type.is_active ? "font-medium" : "font-medium text-muted-foreground"}>{type.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {THERMAL_LABEL[type.thermal_class]} · {type.category_name}
                    {type.is_active ? "" : " · désactivé"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Pager page={page} pages={Math.max(1, Math.ceil(types.total / CATALOG_PAGE_SIZE))} href={(target) => href(filter, target)} />
        <NewType key={filter.categorie} categories={options} defaultCategory={filter.categorie || null} />
      </Section>

      <Section id="categories-title" title="Catégories">
        <p className="text-sm text-muted-foreground">
          Désactiver une catégorie retire du catalogue ses sous-catégories et leurs types ; les équipements déjà enregistrés les gardent.
        </p>
        {tree.length === 0 ? (
          <p className="text-muted-foreground">Aucune catégorie.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {tree.map((category) => (
              <CategoryRow
                key={category.id}
                category={{ id: category.id, name: category.name, position: category.position, is_active: category.is_active, depth: category.depth, root: category.parent_id === null }}
                typesHref={`${href({ ...filter, categorie: category.id })}#types-title`}
              />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

export default function CatalogPage({ searchParams }: PageProps<"/admin/catalogue">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-3xl">
        <AdminBackLink href="/admin">Administration</AdminBackLink>
        <Suspense fallback={<div aria-hidden="true" className="mt-2 h-9 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:catalog.manage">
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Catalogue</h1>
            <div className="mt-8">
              <Suspense
                fallback={
                  <div aria-hidden="true" className="flex flex-col gap-6">
                    <div className="h-11 w-1/2 animate-pulse rounded-md bg-muted" />
                    <div className="h-96 animate-pulse rounded-md bg-muted" />
                  </div>
                }
              >
                <CatalogView searchParams={searchParams} />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
