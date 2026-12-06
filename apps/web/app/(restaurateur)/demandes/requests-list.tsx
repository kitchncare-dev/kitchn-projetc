"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, CircleAlert, CloudUpload } from "lucide-react";

import { useOutbox } from "@/components/offline/offline-banner";
import { buttonVariants } from "@/components/ui/button-variants";
import { DRAFT_KIND } from "@/lib/customer/draft-outbox";
import {
  REQUESTS_PAGE_SIZE,
  REQUEST_STATUSES,
  URGENCY_LABEL,
  requestsBffPath,
  requestsKey,
  type RequestsPage,
  type ServiceRequestSummary,
} from "@/lib/customer/requests";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { cn } from "@/lib/utils";

// Liste R01 branchée sur le cache client (ADR 0013) : premier affichage rendu par le serveur, puis cache
// persistant (lisible hors ligne), relu en arrière-plan. Les brouillons gardés sur l'appareil apparaissent en
// tête, « En attente d'envoi ».

const STATUS_LABEL = new Map(REQUEST_STATUSES.map((status) => [status.value, status.label]));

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

function listHref(status: string | undefined, page = 1) {
  const params = new URLSearchParams();
  if (status) params.set("statut", status);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/demandes?${query}` : "/demandes";
}

export function RequestsList({
  organizationId,
  status,
  page,
  initial,
}: {
  organizationId: string;
  status: string | undefined;
  page: number;
  initial: RequestsPage;
}) {
  const offline = useIsOffline();
  const query = useQuery({
    queryKey: requestsKey(organizationId, status, page),
    queryFn: ({ signal }) => bffGet<RequestsPage>(requestsBffPath(status, page), signal),
    // La copie la plus récente l'emporte : celle du serveur, ou celle du cache restauré.
    initialData: initial,
    initialDataUpdatedAt: initial.fetchedAt,
  });
  const queued = useOutbox().filter(
    (item) => item.kind === DRAFT_KIND && item.status !== "failed",
  );
  const { items, total } = query.data;
  const pages = Math.max(1, Math.ceil(total / REQUESTS_PAGE_SIZE));
  const showQueued = page === 1 && (!status || status === "DRAFT") && queued.length > 0;
  const stale = offline || query.isError;

  return (
    <>
      {stale ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : liste du{" "}
          {dateTimeFormat.format(new Date(query.dataUpdatedAt))}.
        </p>
      ) : null}

      {showQueued ? (
        <section aria-labelledby="queued-title" className="flex flex-col gap-2">
          <h2 id="queued-title" className="text-lg font-semibold">
            En attente d&apos;envoi
          </h2>
          <ul className="divide-y divide-border border-y border-border">
            {queued.map((item) => (
              <li key={item.id} className="flex items-start gap-3 py-4">
                <CloudUpload aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="font-medium">{item.label}</p>
                  <p className="text-sm text-muted-foreground">
                    {item.status === "sending"
                      ? "Enregistrement en cours"
                      : "Brouillon gardé sur cet appareil : il sera enregistré au retour du réseau."}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {items.length === 0 && !showQueued ? (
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
      ) : items.length > 0 ? (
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
      ) : null}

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
    </>
  );
}

function RequestRow({ request }: { request: ServiceRequestSummary }) {
  const urgency =
    request.urgency === "SCHEDULED" && request.scheduled_for
      ? `Planifiée le ${dateTimeFormat.format(new Date(request.scheduled_for))}`
      : URGENCY_LABEL[request.urgency];
  const decisionNeeded = request.allowed_actions.includes("accept_price_increase");
  const resumable = request.status === "DRAFT" && request.allowed_actions.includes("submit");
  const content = (
    <>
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
        {resumable ? (
          <p className="flex items-center gap-1 text-sm font-medium text-primary">
            Reprendre le brouillon
            <ChevronRight aria-hidden="true" className="size-4" />
          </p>
        ) : null}
      </div>
    </>
  );
  const layout = "flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6";
  return (
    <li>
      {resumable ? (
        <Link
          href={`/demandes/nouvelle?brouillon=${encodeURIComponent(request.id)}`}
          className={cn(
            layout,
            "rounded-md hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          )}
        >
          {content}
        </Link>
      ) : (
        <div className={layout}>{content}</div>
      )}
    </li>
  );
}
