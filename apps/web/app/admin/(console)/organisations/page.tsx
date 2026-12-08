import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { FilterLinks, Pager } from "@/components/admin/list-controls";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import {
  ACCOUNT_STATUSES,
  ORGANIZATION_STATUS_FILTER_LABEL,
  ORGANIZATION_STATUS_LABEL,
  ORGANIZATION_TYPES,
  ORGANIZATION_TYPE_FILTER_LABEL,
  ORGANIZATION_TYPE_LABEL,
} from "@/lib/admin/accounts";
import { PAGE_SIZE, fetchOrganizations } from "@/lib/admin/accounts-server";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";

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
  if (!result) return <p className="text-muted-foreground">Liste indisponible.</p>;
  const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <FilterLinks
          label="Filtrer par type"
          options={[null, ...ORGANIZATION_TYPES].map((value) => ({
            label: value ? ORGANIZATION_TYPE_FILTER_LABEL[value] : "Tous les types",
            href: href({ ...filter, type: value }),
            current: value === filter.type,
          }))}
        />
        <FilterLinks
          label="Filtrer par statut"
          options={[null, ...ACCOUNT_STATUSES].map((value) => ({
            label: value ? ORGANIZATION_STATUS_FILTER_LABEL[value] : "Tous les statuts",
            href: href({ ...filter, statut: value }),
            current: value === filter.statut,
          }))}
        />
      </div>

      <form action="/admin/organisations" className="flex flex-col gap-2 sm:flex-row sm:items-end">
        {filter.type ? <input type="hidden" name="type" value={filter.type} /> : null}
        {filter.statut ? <input type="hidden" name="statut" value={filter.statut} /> : null}
        <div className="flex-1">
          <TextField
            label="Rechercher"
            name="q"
            defaultValue={filter.q}
            maxLength={100}
            description="Raison sociale, nom commercial, ville ou début du SIRET."
          />
        </div>
        <Button type="submit" variant="outline" size="touch">
          Rechercher
        </Button>
      </form>

      {result.items.length === 0 ? (
        <p className="text-muted-foreground">
          {filter.q || filter.type || filter.statut ? "Aucune organisation ne correspond." : "Aucune organisation."}
        </p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {result.items.map((organization) => (
            <li key={organization.id}>
              <Link
                href={`/admin/organisations/${organization.id}`}
                className="flex flex-col gap-1 py-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-2"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{organization.trade_name ?? organization.legal_name}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {ORGANIZATION_TYPE_LABEL[organization.type] ?? organization.type}
                    {organization.city ? ` · ${organization.city}` : ""}
                    {organization.siret ? ` · ${organization.siret}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-sm sm:text-right">
                  <span className={organization.status === "SUSPENDED" ? "block font-medium text-destructive" : "block font-medium"}>
                    {ORGANIZATION_STATUS_LABEL[organization.status] ?? organization.status}
                  </span>
                  {organization.archived_at ? <span className="block text-muted-foreground">Archivée</span> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Pager page={page} pages={pages} href={(target) => href(filter, target)} />
    </div>
  );
}

export default function OrganizationsPage({ searchParams }: PageProps<"/admin/organisations">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-4xl">
        <AdminBackLink href="/admin">Administration</AdminBackLink>
        <Suspense fallback={<div aria-hidden="true" className="mt-2 h-9 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:organization.read">
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Organisations</h1>
            <div className="mt-8">
              <Suspense
                fallback={
                  <div aria-hidden="true" className="flex flex-col gap-6">
                    <div className="h-24 w-3/4 animate-pulse rounded-md bg-muted" />
                    <div className="h-64 animate-pulse rounded-md bg-muted" />
                  </div>
                }
              >
                <OrganizationsView searchParams={searchParams} />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
