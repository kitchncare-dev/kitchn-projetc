import type { Metadata } from "next";
import Link from "next/link";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminPage } from "@/components/admin/admin-page";
import { CatalogTabs } from "@/components/admin/catalog-tabs";
import { ListSearch, Pager } from "@/components/admin/list-controls";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { FilterChips } from "@/components/ui/filter-chips";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { ListTools } from "@/components/ui/list-tools";
import { Notice } from "@/components/ui/notice";
import { Panel } from "@/components/ui/panel";
import { RowLink, RowList, RowMeta, RowTitle } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
import { categoryTree } from "@/lib/admin/catalog";
import { CATALOG_PAGE_SIZE, fetchCategories, fetchTypes } from "@/lib/admin/catalog-server";
import { requirePlatform } from "@/lib/admin/guard";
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
  if (!categories || !types)
    return (
      <>
        <Fronton back={<AdminBack />} title="Catalogue" tabs={<CatalogTabs current="types" />} />
        <PageBody>
          <Notice tone="warning">Catalogue indisponible. Rechargez la page dans un instant.</Notice>
        </PageBody>
      </>
    );
  const tree = categoryTree(categories);
  const options = tree.map((category) => ({
    value: category.id,
    label: `${"— ".repeat(category.depth)}${category.name}${category.is_active ? "" : " (désactivée)"}`,
  }));
  const selected = tree.find((category) => category.id === filter.categorie);

  return (
    <>
      <Fronton back={<AdminBack />} title="Catalogue" tabs={<CatalogTabs current="types" />} />
      <PageBody
        aside={
          <Panel
            id="categories-title"
            title="Catégories"
            description="Désactiver une catégorie retire du catalogue ses sous-catégories et leurs types ; les équipements déjà enregistrés les gardent."
          >
            {tree.length === 0 ? (
              <p className="text-muted-foreground">Aucune catégorie.</p>
            ) : (
              <RowList>
                {tree.map((category) => (
                  <CategoryRow
                    key={category.id}
                    category={{ id: category.id, name: category.name, position: category.position, is_active: category.is_active, depth: category.depth, root: category.parent_id === null }}
                    current={category.id === filter.categorie}
                    typesHref={`${href({ ...filter, categorie: category.id })}#types-title`}
                  />
                ))}
              </RowList>
            )}
          </Panel>
        }
      >
        <Panel
          id="types-title"
          title={selected ? selected.name : "Tous les types"}
          description={`${types.total} type${types.total > 1 ? "s" : ""} de produit`}
          action={
            selected ? (
              <Link href={href({ ...filter, categorie: "" })} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                Toutes les catégories
              </Link>
            ) : null
          }
        >
          <ListTools
            search={
              <ListSearch
                action="/admin/catalogue"
                label="Rechercher un type"
                placeholder="Rechercher un type"
                value={filter.q}
                hidden={{ categorie: filter.categorie, etat: filter.etat }}
              />
            }
          >
            <FilterChips
              label="Filtrer par état"
              items={[
                { label: "Tous", value: "" },
                { label: "Actifs", value: "actifs" },
                { label: "Désactivés", value: "inactifs" },
              ].map(({ label, value }) => ({ key: value || "tous", label, href: href({ ...filter, etat: value }), current: value === filter.etat }))}
            />
          </ListTools>
          <NewType key={filter.categorie} categories={options} defaultCategory={filter.categorie || null} />
          {types.items.length === 0 ? (
            <EmptyState title={filter.q || filter.etat || filter.categorie ? "Aucun type ne correspond" : "Aucun type de produit"} />
          ) : (
            <RowList>
              {types.items.map((type) => (
                <li key={type.id}>
                  <RowLink
                    href={`/admin/catalogue/types/${type.id}`}
                    lead={
                      <EquipmentIcon name={type.name} className={type.is_active ? undefined : "text-muted-foreground"} />
                    }
                  >
                    <RowTitle className={type.is_active ? undefined : "text-muted-foreground"}>{type.name}</RowTitle>
                    <RowMeta>
                      {THERMAL_LABEL[type.thermal_class]} · {type.category_name}
                    </RowMeta>
                    {type.is_active ? null : <Status tone="off">Désactivé</Status>}
                  </RowLink>
                </li>
              ))}
            </RowList>
          )}
          <Pager page={page} pages={Math.ceil(types.total / CATALOG_PAGE_SIZE)} href={(target) => href(filter, target)} />
        </Panel>
      </PageBody>
    </>
  );
}

export default function CatalogPage({ searchParams }: PageProps<"/admin/catalogue">) {
  return (
    <AdminPage title="Catalogue" permission="admin:catalog.manage" tabs>
      <CatalogView searchParams={searchParams} />
    </AdminPage>
  );
}
