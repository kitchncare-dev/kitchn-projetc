import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { buttonVariants } from "@/components/ui/button-variants";
import { chipClass } from "@/components/ui/filter-chips";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
import { can } from "@/lib/admin/platform";
import { COMPLIANCE_LABEL, FILTER_LABEL, STRUCTURE_LABEL, VERIFICATION_LABEL, VERIFICATION_STATUSES } from "@/lib/admin/technicians";
import { PAGE_SIZE, fetchTechnicians } from "@/lib/admin/technicians-server";

// A20 : dossiers techniciens (docs/web/pages-admin.md, F10). « À instruire » par défaut ; `?statut=tous` pour
// tout voir, `?q=` pour chercher (raison sociale, SIRET, nom, adresse e-mail), `?page=`.

export const metadata: Metadata = { title: "Techniciens" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });
const ALL = "tous";
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function href(statut: string, q: string, page = 1) {
  const params = new URLSearchParams();
  if (statut !== "SUBMITTED") params.set("statut", statut);
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/admin/techniciens${query ? `?${query}` : ""}`;
}

async function TechniciansView({ searchParams }: { searchParams: PageProps<"/admin/techniciens">["searchParams"] }) {
  const session = await requirePlatform("admin:technician.read");
  const params = await searchParams;
  const raw = first(params.statut);
  const statut = raw === ALL || (raw && (VERIFICATION_STATUSES as readonly string[]).includes(raw)) ? raw : "SUBMITTED";
  const q = (first(params.q) ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(first(params.page) ?? "1", 10) || 1);
  const result = await fetchTechnicians(session.accessToken, { status: statut === ALL ? null : statut, q: q || null, page });
  if (!result) return <p className="text-muted-foreground">Liste indisponible.</p>;
  const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Filtrer par statut">
        <ul className="flex flex-wrap gap-2">
          {[...VERIFICATION_STATUSES, ALL].map((value) => {
            const current = value === statut;
            return (
              <li key={value}>
                <Link
                  href={href(value, q)}
                  aria-current={current ? "page" : undefined}
                  className={chipClass(current)}
                >
                  {value === ALL ? "Tous" : FILTER_LABEL[value]}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <form action="/admin/techniciens" className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {statut !== "SUBMITTED" ? <input type="hidden" name="statut" value={statut} /> : null}
        <div className="flex-1">
          <SearchField label="Rechercher" name="q" defaultValue={q} maxLength={100} placeholder="Raison sociale, SIRET, nom ou adresse e-mail" />
        </div>
        <Button type="submit" variant="outline" size="touch">
          Rechercher
        </Button>
      </form>

      {result.items.length === 0 ? (
        <p className="text-muted-foreground">{q ? "Aucun dossier ne correspond." : "Aucun dossier."}</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {result.items.map((item) => (
            <li key={item.id}>
              <Link
                href={`/admin/techniciens/${item.id}`}
                className="flex flex-col gap-1 py-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-2"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Avatar firstName={item.user.first_name} lastName={item.user.last_name} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{item.legal_name}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {item.user.first_name} {item.user.last_name} · {STRUCTURE_LABEL[item.technician_structure] ?? item.technician_structure}
                      {item.siret ? ` · ${item.siret}` : ""}
                    </span>
                  </span>
                </span>
                <span className="shrink-0 text-sm sm:text-right">
                  <span className="block font-medium">{VERIFICATION_LABEL[item.verification_status] ?? item.verification_status}</span>
                  <span className="block text-muted-foreground">
                    {item.verification_status === "ACCEPTED" && item.compliance_status !== "OK"
                      ? COMPLIANCE_LABEL[item.compliance_status] ?? item.compliance_status
                      : item.submitted_at
                        ? `Envoyé le ${dateFormat.format(new Date(item.submitted_at))}`
                        : `Créé le ${dateFormat.format(new Date(item.created_at))}`}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-between gap-2">
          {page > 1 ? (
            <Link href={href(statut, q, page - 1)} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Précédente
            </Link>
          ) : <span />}
          <span className="text-sm text-muted-foreground">
            Page {page} sur {pages}
          </span>
          {page < pages ? (
            <Link href={href(statut, q, page + 1)} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Suivante
            </Link>
          ) : <span />}
        </nav>
      ) : null}

      {can(session.platform, "admin:technician.read") ? (
        <Link href="/admin/justificatifs" className="self-start font-medium underline underline-offset-4">
          Types de justificatifs
        </Link>
      ) : null}
    </div>
  );
}

export default function TechniciansPage({ searchParams }: PageProps<"/admin/techniciens">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-4xl">
        <AdminBackLink href="/admin">Administration</AdminBackLink>
        <Suspense fallback={<div aria-hidden="true" className="mt-2 h-9 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:technician.read">
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Techniciens</h1>
            <div className="mt-8">
              <Suspense
                fallback={
                  <div aria-hidden="true" className="flex flex-col gap-6">
                    <div className="h-11 w-3/4 animate-pulse rounded-md bg-muted" />
                    <div className="h-64 animate-pulse rounded-md bg-muted" />
                  </div>
                }
              >
                <TechniciansView searchParams={searchParams} />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
