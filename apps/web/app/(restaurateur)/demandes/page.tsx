import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CircleCheck, Plus } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { REQUEST_STATUSES, parsePage, parseStatus } from "@/lib/customer/requests";
import { fetchRequestsPage } from "@/lib/customer/requests-server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { RequestsList } from "./requests-list";

// R01 : mes demandes (docs/web/pages-restaurateur.md, F13), accueil de l'espace restaurateur.
// Premier affichage rendu ici, puis la liste vit dans le cache client (ADR 0013) : lisible hors ligne.
// Le suivi d'une demande (R03) viendra avec sa page ; un brouillon se reprend dans « Nouvelle demande ».

export const metadata: Metadata = { title: "Mes demandes" };

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

function filterHref(status: string | undefined) {
  return status ? `/demandes?statut=${status}` : "/demandes";
}

async function Requests({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé

  const params = await searchParams;
  const status = parseStatus(first(params.statut));
  const page = parsePage(first(params.page));
  const justSent = first(params.envoyee) === "1";
  const canCreate = organization.permissions.includes("request.create");

  if (!organization.permissions.includes("request.read")) {
    return (
      <p className="text-muted-foreground">
        Votre rôle dans {organization.trade_name ?? organization.legal_name} ne
        donne pas accès aux demandes d&apos;intervention. Demandez-le à un
        responsable de votre organisation.
      </p>
    );
  }

  const initial = await fetchRequestsPage(session.accessToken, organization.id, status, page);
  if (!initial) return null; // session perdue : proxy.ts redirige à la prochaine navigation

  return (
    <div className="flex flex-col gap-6">
      {justSent ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-md border border-border bg-card px-4 py-3"
        >
          <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          <span>
            <span className="block font-medium">Demande envoyée</span>
            <span className="block text-sm text-muted-foreground">
              Les techniciens qualifiés et proches sont prévenus. Vous serez
              averti dès que l&apos;un d&apos;eux l&apos;accepte.
            </span>
          </span>
        </p>
      ) : null}
      {canCreate ? (
        <Link
          href="/demandes/nouvelle"
          className={buttonVariants({ size: "touch", className: "w-full sm:w-auto sm:self-start" })}
        >
          <Plus aria-hidden="true" data-icon="inline-start" />
          Nouvelle demande
        </Link>
      ) : null}
      <nav aria-label="Filtrer par statut">
        <ul className="flex flex-wrap gap-2">
          {[{ value: undefined, filter: "Toutes" }, ...REQUEST_STATUSES].map((item) => {
            const current = item.value === status;
            return (
              <li key={item.filter}>
                <Link
                  href={filterHref(item.value)}
                  aria-current={current ? "page" : undefined}
                  className={buttonVariants({
                    variant: current ? "default" : "outline",
                    size: "lg",
                    className: "min-h-11 px-3",
                  })}
                >
                  {item.filter}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <RequestsList
        key={`${status ?? "all"}:${page}`}
        organizationId={organization.id}
        status={status}
        page={page}
        initial={initial}
      />
    </div>
  );
}

function RequestsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-11 w-3/4 animate-pulse rounded-md bg-muted" />
      <div className="h-20 animate-pulse rounded-md bg-muted" />
      <div className="h-20 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function RequestsPage({ searchParams }: PageProps<"/demandes">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-4xl">
        <h1 className="text-3xl font-semibold tracking-tight">Mes demandes</h1>
        <div className="mt-8">
          <Suspense fallback={<RequestsSkeleton />}>
            <Requests searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
