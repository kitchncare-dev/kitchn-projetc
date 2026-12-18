import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { FilterLinks, Pager } from "@/components/admin/list-controls";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { ACCOUNT_STATUSES, ACCOUNT_STATUS_LABEL, STATUS_FILTER_LABEL, lastActivityLabel } from "@/lib/admin/accounts";
import { PAGE_SIZE, fetchUsers } from "@/lib/admin/accounts-server";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";

// A10 : comptes utilisateurs (docs/web/pages-admin.md, F06). Tous les statuts par défaut ; `?statut=`,
// `?q=` (adresse e-mail, prénom, nom) et `?page=`.

export const metadata: Metadata = { title: "Utilisateurs" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" });
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function href(statut: string | null, q: string, page = 1) {
  const params = new URLSearchParams();
  if (statut) params.set("statut", statut);
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/admin/utilisateurs${query ? `?${query}` : ""}`;
}

async function UsersView({ searchParams }: { searchParams: PageProps<"/admin/utilisateurs">["searchParams"] }) {
  const session = await requirePlatform("admin:user.read");
  const params = await searchParams;
  const raw = first(params.statut);
  const statut = raw && (ACCOUNT_STATUSES as readonly string[]).includes(raw) ? raw : null;
  const q = (first(params.q) ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(first(params.page) ?? "1", 10) || 1);
  const result = await fetchUsers(session.accessToken, { status: statut, q: q || null, page });
  if (!result) return <p className="text-muted-foreground">Liste indisponible.</p>;
  const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-6">
      <FilterLinks
        label="Filtrer par statut"
        options={[null, ...ACCOUNT_STATUSES].map((value) => ({
          label: value ? STATUS_FILTER_LABEL[value] : "Tous",
          href: href(value, q),
          current: value === statut,
        }))}
      />

      <form action="/admin/utilisateurs" className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {statut ? <input type="hidden" name="statut" value={statut} /> : null}
        <div className="flex-1">
          <SearchField label="Rechercher" name="q" defaultValue={q} maxLength={100} placeholder="Adresse e-mail, prénom ou nom" />
        </div>
        <Button type="submit" variant="outline" size="touch">
          Rechercher
        </Button>
      </form>

      {result.items.length === 0 ? (
        <p className="text-muted-foreground">{q || statut ? "Aucun compte ne correspond." : "Aucun compte."}</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {result.items.map((user) => (
            <li key={user.id}>
              <Link
                href={`/admin/utilisateurs/${user.id}`}
                className="flex flex-col gap-1 py-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-2"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {user.first_name} {user.last_name}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">{user.email}</span>
                </span>
                <span className="shrink-0 text-sm sm:text-right">
                  <span className={user.status === "SUSPENDED" ? "block font-medium text-destructive" : "block font-medium"}>
                    {ACCOUNT_STATUS_LABEL[user.status] ?? user.status}
                  </span>
                  <span className="block text-muted-foreground tabular-nums">{lastActivityLabel(user.last_activity_at)}</span>
                  <span className="block text-muted-foreground">Inscrit le {dateFormat.format(new Date(user.created_at))}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Pager page={page} pages={pages} href={(target) => href(statut, q, target)} />
    </div>
  );
}

export default function UsersPage({ searchParams }: PageProps<"/admin/utilisateurs">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-4xl">
        <AdminBackLink href="/admin">Administration</AdminBackLink>
        <Suspense fallback={<div aria-hidden="true" className="mt-2 h-9 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:user.read">
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Utilisateurs</h1>
            <div className="mt-8">
              <Suspense
                fallback={
                  <div aria-hidden="true" className="flex flex-col gap-6">
                    <div className="h-11 w-1/2 animate-pulse rounded-md bg-muted" />
                    <div className="h-64 animate-pulse rounded-md bg-muted" />
                  </div>
                }
              >
                <UsersView searchParams={searchParams} />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
