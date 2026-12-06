import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CircleAlert, CircleCheck, Plus } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { apiFetch } from "@/lib/api/server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";
import { cn } from "@/lib/utils";

// R01 : mes demandes (docs/web/pages-restaurateur.md, F13), accueil de l'espace restaurateur.
// Le suivi d'une demande (R03) viendra avec sa page : les lignes ne sont pas encore des liens.

export const metadata: Metadata = { title: "Mes demandes" };

const PAGE_SIZE = 20;

type ServiceRequest = {
  id: string;
  establishment: { id: string; name: string };
  equipment: { id: string; display_name: string };
  urgency: "URGENT" | "NORMAL" | "SCHEDULED";
  scheduled_for: string | null;
  status: string;
  submitted_at: string | null;
  allowed_actions: string[];
  created_at: string;
};

// Libellés des statuts de l'API (REQUEST_STATUSES), dans l'ordre des filtres.
const STATUSES: { value: string; label: string; filter: string }[] = [
  { value: "SUBMITTED", label: "Recherche d'un technicien", filter: "En recherche" },
  { value: "ASSIGNED", label: "Technicien trouvé", filter: "Technicien trouvé" },
  { value: "NO_TECHNICIAN", label: "Aucun technicien disponible", filter: "Sans technicien" },
  { value: "DRAFT", label: "Brouillon", filter: "Brouillons" },
  { value: "CANCELLED", label: "Annulée", filter: "Annulées" },
];
const STATUS_LABEL = new Map(STATUSES.map((status) => [status.value, status.label]));

const URGENCY: Record<ServiceRequest["urgency"], string> = {
  URGENT: "Urgente",
  NORMAL: "Normale",
  SCHEDULED: "Planifiée",
};

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Paris",
});
const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

function listHref(status: string | undefined, page = 1) {
  const params = new URLSearchParams();
  if (status) params.set("statut", status);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/demandes?${query}` : "/demandes";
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
  const requested = first(params.statut);
  const status = STATUSES.some((item) => item.value === requested) ? requested : undefined;
  const page = Math.max(1, Math.floor(Number(first(params.page))) || 1);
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

  const query = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String((page - 1) * PAGE_SIZE),
  });
  if (status) query.set("status", status);
  const response = await apiFetch(
    `/v1/organizations/${encodeURIComponent(organization.id)}/service-requests?${query}`,
    { accessToken: session.accessToken },
  );
  if (!response.ok) throw new Error("Demandes indisponibles");
  const { items, total } = (await response.json()) as {
    items: ServiceRequest[];
    total: number;
  };
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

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
          {[{ value: undefined, filter: "Toutes" }, ...STATUSES].map((item) => {
            const current = item.value === status;
            return (
              <li key={item.filter}>
                <Link
                  href={listHref(item.value)}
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

      {items.length === 0 ? (
        <div className="border-y border-border py-8">
          <h2 className="text-xl font-semibold">
            {status ? "Aucune demande avec ce statut" : "Aucune demande pour l'instant"}
          </h2>
          <p className="mt-2 max-w-prose text-muted-foreground">
            {status
              ? "Les demandes de votre organisation qui ont ce statut apparaîtront ici."
              : "Les demandes d'intervention de votre organisation apparaîtront ici, avec leur avancement : recherche d'un technicien, technicien trouvé, devis."}
          </p>
          {status ? (
            <Link
              href="/demandes"
              className={buttonVariants({ variant: "outline", size: "touch", className: "mt-6" })}
            >
              Voir toutes les demandes
            </Link>
          ) : null}
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {total} demande{total > 1 ? "s" : ""}
            {pages > 1 ? ` · page ${page} sur ${pages}` : ""}
          </p>
          <ul className="divide-y divide-border border-y border-border">
            {items.map((item) => (
              <RequestRow key={item.id} request={item} />
            ))}
          </ul>
        </>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex justify-between gap-4">
          {page > 1 ? (
            <Link
              href={listHref(status, page - 1)}
              className={buttonVariants({ variant: "outline", size: "touch" })}
            >
              Plus récentes
            </Link>
          ) : (
            <span />
          )}
          {page < pages ? (
            <Link
              href={listHref(status, page + 1)}
              className={buttonVariants({ variant: "outline", size: "touch" })}
            >
              Plus anciennes
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

function RequestRow({ request }: { request: ServiceRequest }) {
  const urgency =
    request.urgency === "SCHEDULED" && request.scheduled_for
      ? `Planifiée le ${dateTimeFormat.format(new Date(request.scheduled_for))}`
      : URGENCY[request.urgency];
  const decisionNeeded = request.allowed_actions.includes("accept_price_increase");
  return (
    <li className="flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="font-medium">{request.equipment.display_name}</p>
        <p className="text-sm text-muted-foreground">
          {request.establishment.name} · {urgency}
        </p>
      </div>
      <div className="flex flex-col gap-1 sm:items-end sm:text-right">
        <p
          className={cn(
            "text-sm font-medium",
            request.urgency === "URGENT" && request.status === "SUBMITTED" && "text-primary",
          )}
        >
          {STATUS_LABEL.get(request.status) ?? request.status}
        </p>
        <p className="text-sm text-muted-foreground">
          {request.submitted_at
            ? `Envoyée le ${dateFormat.format(new Date(request.submitted_at))}`
            : `Créée le ${dateFormat.format(new Date(request.created_at))}`}
        </p>
        {decisionNeeded ? (
          <p className="flex items-center gap-1 text-sm font-medium text-primary">
            <CircleAlert aria-hidden="true" className="size-4" />
            Décision attendue : hausse des frais proposée
          </p>
        ) : null}
      </div>
    </li>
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
